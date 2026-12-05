import asyncio
import os
import re
import json
import uuid
import pandas as pd
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.config import UPLOAD_DIR
from app.models.dataset import Dataset
from app.models.post import SocialPost
from app.models.user import SocialUser
from app.models.relationship import UserRelationship
from app.models.topic import TopicCluster
from app.models.community import Community
from app.models.job import ProcessingJob
from app.schemas.dataset import DatasetResponse, SyntheticDatasetRequest, LiveIngestRequest
from app.utils.synthetic_data import generate_synthetic_social_dataset
from app.utils.live_ingestion import fetch_live_hackernews_dataset
from app.ml.preprocessor import clean_social_text
from app.ml.topic_engine import topic_engine
from app.ml.graph_engine import community_engine
from app.ml.cross_analyzer import cross_analyzer

router = APIRouter(prefix="/datasets", tags=["Datasets"])

def execute_full_dataset_pipeline(dataset_id: int, db: Session, job_id: Optional[str] = None):
    """
    Executes Topic Discovery, Community Detection, and Cross-Analysis in one coordinated pass.
    Saves all results into DB models.
    """
    if job_id:
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if job:
            job.status = "processing"
            job.progress = 10.0
            job.message = "Running Topic Discovery (embeddings + clustering)..."
            db.commit()

    # Fetch posts, users, relationships
    posts = db.query(SocialPost).filter(SocialPost.dataset_id == dataset_id).all()
    users = db.query(SocialUser).filter(SocialUser.dataset_id == dataset_id).all()
    rels = db.query(UserRelationship).filter(UserRelationship.dataset_id == dataset_id).all()

    if not posts or not users:
        if job_id and job:
            job.status = "failed"
            job.message = "Dataset has no posts or users to analyze"
            db.commit()
        return

    # 1. Topic Discovery Pipeline
    raw_texts = [p.text for p in posts]
    topic_res = topic_engine.run_full_pipeline(
        raw_texts=raw_texts,
        algorithm="hdbscan",
        feature_extractor="embeddings"
    )

    if job_id and job:
        job.progress = 50.0
        job.message = "Running Community Discovery (graph + Louvain modularity)..."
        db.commit()

    # Clear previous topics for this dataset
    db.query(TopicCluster).filter(TopicCluster.dataset_id == dataset_id).delete()

    # Save new TopicClusters
    topic_label_to_id = {}
    for t in topic_res["cluster_summaries"]:
        tc = TopicCluster(
            dataset_id=dataset_id,
            cluster_label_id=t["cluster_label_id"],
            name=t["name"],
            top_keywords=t["top_keywords"],
            representative_posts=t["representative_posts"],
            post_count=t["post_count"],
            percentage=t["percentage"],
            coherence_score=t["coherence_score"],
            color=t["color"]
        )
        db.add(tc)
        db.flush()
        topic_label_to_id[t["cluster_label_id"]] = tc.id

    # Update posts with topic assignment and 3D UMAP coordinates
    labels = topic_res["labels"]
    coords = topic_res["coords_3d"]
    for i, p in enumerate(posts):
        p.topic_cluster_id = labels[i]
        p.is_outlier = (labels[i] == -1)
        p.embedding_x = float(coords[i][0])
        p.embedding_y = float(coords[i][1])
        p.embedding_z = float(coords[i][2]) if len(coords[i]) > 2 else 0.0

    # 2. Community Discovery Pipeline
    user_dicts = [
        {
            "user_id_str": u.user_id_str,
            "username": u.username,
            "follower_count": u.follower_count,
            "following_count": u.following_count
        }
        for u in users
    ]
    rel_dicts = [
        {
            "source_user_id_str": r.source_user_id_str,
            "target_user_id_str": r.target_user_id_str,
            "interaction_weight": r.interaction_weight,
            "relationship_type": r.relationship_type
        }
        for r in rels
    ]

    # Build post_dicts with topic assignments & text for community real-naming
    post_dicts_for_comm = [
        {
            "user_id_str": p.user_id_str,
            "text": p.text,
            "likes": p.likes or 0,
            "topic_cluster_id": p.topic_cluster_id,
            "topic_name": next(
                (t["name"] for t in topic_res["cluster_summaries"] if t["cluster_label_id"] == p.topic_cluster_id),
                "General"
            )
        }
        for p in posts
    ]
    comm_res = community_engine.run_community_pipeline(user_dicts, rel_dicts, post_dicts=post_dicts_for_comm)
    if job_id and job:
        job.progress = 80.0
        job.message = "Synthesizing Cross-Sectional Topic-Community Matrix..."
        db.commit()

    # Clear previous communities for this dataset
    db.query(Community).filter(Community.dataset_id == dataset_id).delete()

    # Save new Communities
    for c in comm_res["communities"]:
        comm_obj = Community(
            dataset_id=dataset_id,
            community_label_id=c["community_label_id"],
            name=c["name"],
            member_count=c["member_count"],
            internal_density=c["internal_density"],
            modularity_contribution=c["modularity_contribution"],
            top_discussed_topics=[],
            color=c["color"]
        )
        db.add(comm_obj)

    # Update users with community assignments and 3D spring coordinates
    node_map = {n["id"]: n for n in comm_res["nodes"]}
    for u in users:
        if u.user_id_str in node_map:
            n = node_map[u.user_id_str]
            u.community_id = n["community_id"]
            u.degree_centrality = n["degree"]
            u.betweenness_centrality = n["betweenness"]
            u.pagerank = n["pagerank"]
            u.pos_x = n["x"]
            u.pos_y = n["y"]
            u.pos_z = n["z"]

    db.commit()

    # 3. Cross-Analysis
    post_dicts = [
        {"user_id_str": p.user_id_str, "topic_cluster_id": p.topic_cluster_id}
        for p in posts
    ]
    user_briefs = [
        {"user_id_str": u.user_id_str, "community_id": u.community_id}
        for u in users
    ]
    cross_res = cross_analyzer.analyze_topic_community_relationships(
        user_briefs, post_dicts, topic_res["cluster_summaries"], comm_res["communities"]
    )

    # Update communities with top discussed topics
    for c_info in cross_res["communities"]:
        c_db = db.query(Community).filter(
            Community.dataset_id == dataset_id,
            Community.community_label_id == c_info["id"]
        ).first()
        if c_db:
            c_db.top_discussed_topics = c_info.get("top_discussed_topics", [])

    if job_id and job:
        job.status = "completed"
        job.progress = 100.0
        job.message = "Analysis complete"
        job.completed_at = datetime.utcnow()
        job.result_summary = {
            "num_topics": len(topic_res["cluster_summaries"]),
            "num_communities": len(comm_res["communities"]),
            "modularity": comm_res["modularity"],
            "duration_ms": topic_res["duration_ms"] + comm_res["duration_ms"]
        }

    db.commit()

@router.get("", response_model=List[DatasetResponse])
def list_datasets(db: Session = Depends(get_db)):
    return db.query(Dataset).order_by(Dataset.created_at.desc()).all()


@router.get("/live-status")
def get_live_sync_status():
    from app.utils.live_sync import sync_state
    return dict(sync_state)


@router.post("/sync-now")
async def trigger_live_sync_now(dataset_id: Optional[int] = Query(None)):
    from app.utils.live_sync import run_live_sync_once
    return await run_live_sync_once(target_dataset_id=dataset_id)


@router.get("/live-stream")
async def stream_live_sync_events():
    from app.utils.live_sync import sync_state, wait_for_sync_event

    async def event_generator():
        last_ver = -1
        last_status = None
        while True:
            cur_ver = sync_state["version"]
            cur_status = sync_state["status"]
            if cur_ver != last_ver or cur_status != last_status:
                last_ver = cur_ver
                last_status = cur_status
                yield f"data: {json.dumps(sync_state)}\n\n"
            snapshot = await wait_for_sync_event(last_ver, timeout=20.0)
            if snapshot["version"] == last_ver and snapshot["status"] == last_status:
                yield ": keepalive\n\n"
            await asyncio.sleep(0.05)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/{dataset_id}", response_model=DatasetResponse)
def get_dataset(dataset_id: int, db: Session = Depends(get_db)):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return ds

@router.delete("/{dataset_id}")
def delete_dataset(dataset_id: int, db: Session = Depends(get_db)):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    db.delete(ds)
    db.commit()
    return {"message": f"Dataset {dataset_id} deleted successfully"}

@router.post("/synthetic", response_model=DatasetResponse)
def create_synthetic_dataset(
    req: SyntheticDatasetRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    # 1. Create dataset record
    ds = Dataset(
        name=req.name,
        description=req.description,
        is_synthetic=True,
        num_posts=req.num_posts,
        num_users=req.num_users
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    # 2. Generate synthetic data
    raw_data = generate_synthetic_social_dataset(
        num_posts=req.num_posts,
        num_users=req.num_users,
        outlier_ratio=req.outlier_ratio
    )

    # 3. Insert users
    for u in raw_data["users"]:
        user_obj = SocialUser(
            dataset_id=ds.id,
            user_id_str=u["user_id_str"],
            username=u["username"],
            follower_count=u["follower_count"],
            following_count=u["following_count"],
            community_id=u.get("ground_truth_community", 0)
        )
        db.add(user_obj)

    # 4. Insert relationships
    for r in raw_data["relationships"]:
        rel_obj = UserRelationship(
            dataset_id=ds.id,
            source_user_id_str=r["source_user_id_str"],
            target_user_id_str=r["target_user_id_str"],
            relationship_type=r["relationship_type"],
            interaction_weight=r["interaction_weight"]
        )
        db.add(rel_obj)

    # 5. Insert posts
    for p in raw_data["posts"]:
        post_obj = SocialPost(
            dataset_id=ds.id,
            post_id_str=p["post_id_str"],
            user_id_str=p["user_id_str"],
            text=p["text"],
            cleaned_text=clean_social_text(p["text"]),
            timestamp=p["timestamp"],
            likes=p["likes"],
            comments=p["comments"],
            shares=p["shares"],
            is_outlier=p["is_outlier"]
        )
        db.add(post_obj)

    ds.num_relationships = len(raw_data["relationships"])
    db.commit()

    # 6. Execute full initial ML pipeline synchronously so dataset is immediately ready for exploration
    execute_full_dataset_pipeline(ds.id, db)
    db.refresh(ds)
    return ds


@router.post("/ingest-live", response_model=DatasetResponse)
async def ingest_live_dataset(
    req: LiveIngestRequest,
    db: Session = Depends(get_db)
):
    """
    Fetches real public social discussions & reply graphs from the Hacker News Algolia API
    and executes the full Topic Discovery + Community Detection + Cross-Analysis pipelines.
    """
    try:
        raw_data = await fetch_live_hackernews_dataset(
            query=req.query,
            days_back=req.days_back,
            max_posts=req.max_posts,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch live public data: {e}")

    if not raw_data["posts"]:
        raise HTTPException(
            status_code=400,
            detail="No real posts returned for the requested query/time window."
        )

    scope_label = f" (topic: {req.query})" if req.query.strip() else ""
    ds = Dataset(
        name=req.name,
        description=f"Live real public social posts & reply threads ingested from Hacker News{scope_label} over the past {req.days_back} days.",
        is_synthetic=False,
        num_posts=len(raw_data["posts"]),
        num_users=len(raw_data["users"]),
        num_relationships=len(raw_data["relationships"]),
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    for u in raw_data["users"]:
        db.add(SocialUser(
            dataset_id=ds.id,
            user_id_str=u["user_id_str"],
            username=u["username"],
            follower_count=u["follower_count"],
            following_count=u["following_count"],
            community_id=0,
        ))

    for r in raw_data["relationships"]:
        db.add(UserRelationship(
            dataset_id=ds.id,
            source_user_id_str=r["source_user_id_str"],
            target_user_id_str=r["target_user_id_str"],
            relationship_type=r["relationship_type"],
            interaction_weight=r["interaction_weight"],
        ))

    for p in raw_data["posts"]:
        db.add(SocialPost(
            dataset_id=ds.id,
            post_id_str=p["post_id_str"],
            user_id_str=p["user_id_str"],
            text=p["text"],
            cleaned_text=clean_social_text(p["text"]),
            timestamp=p["timestamp"],
            likes=p["likes"],
            comments=p["comments"],
            shares=p["shares"],
            is_outlier=False,
        ))

    db.commit()
    execute_full_dataset_pipeline(ds.id, db)
    db.refresh(ds)
    return ds

def _parse_upload_timestamp(val) -> datetime:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return datetime.utcnow()
    try:
        parsed = pd.to_datetime(val, utc=True, errors="coerce")
        if pd.isna(parsed):
            return datetime.utcnow()
        return parsed.to_pydatetime().replace(tzinfo=None)
    except Exception:
        return datetime.utcnow()


@router.post("/upload", response_model=DatasetResponse)
async def upload_dataset(
    file: UploadFile = File(...),
    name: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    dataset_name = name or file.filename.rsplit(".", 1)[0]
    filename = f"{uuid.uuid4().hex}_{file.filename}"
    file_path = str(UPLOAD_DIR / filename)

    content = await file.read()
    with open(file_path, "wb") as f:
        f.write(content)

    posts_to_insert = []
    users_to_insert = []
    rels_to_insert = []

    # Parse JSON or CSV
    if file.filename.endswith(".json"):
        try:
            data = json.loads(content.decode("utf-8"))
            if isinstance(data, dict):
                posts_raw = data.get("posts", [])
                users_raw = data.get("users", [])
                rels_raw = data.get("relationships", [])
            elif isinstance(data, list):
                posts_raw = data
                users_raw = []
                rels_raw = []
            else:
                raise ValueError("Invalid JSON structure")
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to parse JSON: {e}")

        for idx, p in enumerate(posts_raw):
            text = p.get("text", "")
            if not text:
                continue
            u_id = str(p.get("user_id") or p.get("user_id_str") or f"user_{idx % 20}")
            ts_val = p.get("timestamp") or p.get("created_at") or p.get("date")
            posts_to_insert.append({
                "post_id_str": str(p.get("post_id") or f"p_{idx}"),
                "user_id_str": u_id,
                "text": text,
                "timestamp": _parse_upload_timestamp(ts_val),
                "likes": int(p.get("likes", 0)),
                "comments": int(p.get("comments", 0)),
                "shares": int(p.get("shares", 0))
            })

        for u in users_raw:
            users_to_insert.append({
                "user_id_str": str(u.get("user_id_str") or u.get("id")),
                "username": str(u.get("username", u.get("user_id_str"))),
                "follower_count": int(u.get("follower_count", 100)),
                "following_count": int(u.get("following_count", 100))
            })

        for r in rels_raw:
            rels_to_insert.append({
                "source_user_id_str": str(r.get("source_user_id_str") or r.get("source")),
                "target_user_id_str": str(r.get("target_user_id_str") or r.get("target")),
                "interaction_weight": float(r.get("interaction_weight", 1.0)),
                "relationship_type": str(r.get("relationship_type", "follow"))
            })

    elif file.filename.endswith(".csv"):
        try:
            df = pd.read_csv(file_path)
            # Check column names
            text_col = next((c for c in df.columns if c.lower() in ["text", "post", "content", "tweet"]), None)
            if not text_col:
                raise HTTPException(status_code=400, detail="CSV must contain a 'text' or 'content' column.")

            user_col = next((c for c in df.columns if c.lower() in ["user_id", "author_id", "username", "user", "author"]), None)
            ts_col = next((c for c in df.columns if c.lower() in ["timestamp", "created_at", "date", "time"]), None)

            for idx, row in df.iterrows():
                txt = str(row[text_col])
                if not txt or txt.lower() == "nan":
                    continue
                uid = str(row[user_col]) if user_col else f"user_{idx % 25}"
                posts_to_insert.append({
                    "post_id_str": str(row.get("post_id", f"p_{idx}")) if "post_id" in row else f"p_{idx}",
                    "user_id_str": uid,
                    "text": txt,
                    "timestamp": _parse_upload_timestamp(row[ts_col]) if ts_col else datetime.utcnow(),
                    "likes": int(row.get("likes", 0)) if "likes" in row and not pd.isna(row.get("likes")) else 0,
                    "comments": int(row.get("comments", 0)) if "comments" in row and not pd.isna(row.get("comments")) else 0,
                    "shares": int(row.get("shares", 0)) if "shares" in row and not pd.isna(row.get("shares")) else 0
                })
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {e}")

    # Deduce unique users if not explicitly provided
    if not users_to_insert:
        unique_uids = set(p["user_id_str"] for p in posts_to_insert)
        for u_id in unique_uids:
            users_to_insert.append({
                "user_id_str": u_id,
                "username": u_id,
                "follower_count": 150,
                "following_count": 100
            })

    # Extract @mention relationships automatically when no explicit edges provided
    if not rels_to_insert:
        valid_uids = {u["user_id_str"] for u in users_to_insert}
        mention_re = re.compile(r"@([A-Za-z0-9_.-]+)")
        for p in posts_to_insert:
            for mentioned in mention_re.findall(p["text"]):
                if mentioned in valid_uids and mentioned != p["user_id_str"]:
                    rels_to_insert.append({
                        "source_user_id_str": p["user_id_str"],
                        "target_user_id_str": mentioned,
                        "interaction_weight": 1.5,
                        "relationship_type": "mention"
                    })

    # Create dataset record
    ds = Dataset(
        name=dataset_name,
        description=description or f"Uploaded dataset with {len(posts_to_insert)} posts",
        file_path=file_path,
        is_synthetic=False,
        num_posts=len(posts_to_insert),
        num_users=len(users_to_insert),
        num_relationships=len(rels_to_insert)
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    for u in users_to_insert:
        db.add(SocialUser(
            dataset_id=ds.id,
            user_id_str=u["user_id_str"],
            username=u["username"],
            follower_count=u["follower_count"],
            following_count=u["following_count"]
        ))

    for r in rels_to_insert:
        db.add(UserRelationship(
            dataset_id=ds.id,
            source_user_id_str=r["source_user_id_str"],
            target_user_id_str=r["target_user_id_str"],
            interaction_weight=r["interaction_weight"],
            relationship_type=r["relationship_type"]
        ))

    for p in posts_to_insert:
        db.add(SocialPost(
            dataset_id=ds.id,
            post_id_str=p["post_id_str"],
            user_id_str=p["user_id_str"],
            text=p["text"],
            cleaned_text=clean_social_text(p["text"]),
            timestamp=p.get("timestamp") or datetime.utcnow(),
            likes=p["likes"],
            comments=p["comments"],
            shares=p["shares"]
        ))

    db.commit()

    # Run ML analysis
    execute_full_dataset_pipeline(ds.id, db)
    db.refresh(ds)
    return ds
