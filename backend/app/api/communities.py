from typing import List, Optional, Dict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from collections import Counter

from app.database import get_db
from app.models.dataset import Dataset
from app.models.user import SocialUser
from app.models.relationship import UserRelationship
from app.models.community import Community
from app.models.topic import TopicCluster
from app.models.post import SocialPost
from app.schemas.community import (
    CommunityResponse,
    CommunityRunRequest,
    NetworkNode,
    NetworkEdge,
    NetworkGraphResponse
)
from app.ml.graph_engine import community_engine, resolve_community_name_map
from app.ml.cross_analyzer import cross_analyzer

router = APIRouter(prefix="/communities", tags=["Communities"])

@router.get("", response_model=List[CommunityResponse])
def get_communities(
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    ds_id = dataset_id
    if not ds_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            return []
        ds_id = latest.id

    comms = (
        db.query(Community)
        .filter(Community.dataset_id == ds_id)
        .order_by(Community.member_count.desc())
        .all()
    )
    if comms and any((c.name or "").startswith("Community #") for c in comms):
        users = db.query(SocialUser).filter(SocialUser.dataset_id == ds_id).all()
        posts = db.query(SocialPost).filter(SocialPost.dataset_id == ds_id).all()
        topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == ds_id).all()
        name_map = resolve_community_name_map(
            comms, users, posts, {t.cluster_label_id: t.name for t in topics}
        )
        for c in comms:
            c.name = name_map.get(c.community_label_id, c.name)
    return comms



@router.get("/network", response_model=NetworkGraphResponse)
def get_network_graph(
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    if not dataset_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            return NetworkGraphResponse(
                dataset_id=0, nodes=[], edges=[], communities=[],
                modularity=0.0, density=0.0, num_nodes=0, num_edges=0
            )
        dataset_id = latest.id

    users = db.query(SocialUser).filter(SocialUser.dataset_id == dataset_id).all()
    rels = db.query(UserRelationship).filter(UserRelationship.dataset_id == dataset_id).all()
    comms = db.query(Community).filter(Community.dataset_id == dataset_id).all()

    color_map = {c.community_label_id: c.color for c in comms}

    # Build topic name map & posts lookup
    topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == dataset_id).all()
    topic_name_map = {t.cluster_label_id: t.name for t in topics}
    posts_data = db.query(SocialPost).filter(SocialPost.dataset_id == dataset_id).all()
    name_map = resolve_community_name_map(comms, users, posts_data, topic_name_map)

    user_topic_counts: Dict[str, Counter] = {}
    for p in posts_data:
        if p.topic_cluster_id is not None and p.topic_cluster_id != -1:
            user_topic_counts.setdefault(p.user_id_str, Counter())[p.topic_cluster_id] += 1

    user_primary_topic: Dict[str, str] = {}
    for uid, counter in user_topic_counts.items():
        best_tid = counter.most_common(1)[0][0]
        user_primary_topic[uid] = topic_name_map.get(best_tid, "General")

    nodes = []
    for u in users:
        cid = u.community_id if u.community_id is not None else 0
        nodes.append(NetworkNode(
            id=u.user_id_str,
            username=u.username,
            community_id=cid,
            community_name=name_map.get(cid, f"Community #{cid+1}"),
            color=color_map.get(cid, "#4FA3E0"),
            degree=round(u.degree_centrality or 0.0, 4),
            betweenness=round(u.betweenness_centrality or 0.0, 4),
            pagerank=round(u.pagerank or 0.0, 4),
            followers=u.follower_count or 0,
            following=u.following_count or 0,
            primary_topic=user_primary_topic.get(u.user_id_str, "General"),
            x=u.pos_x or 0.0,
            y=u.pos_y or 0.0,
            z=u.pos_z or 0.0
        ))

    edges = [
        NetworkEdge(
            source=r.source_user_id_str,
            target=r.target_user_id_str,
            weight=r.interaction_weight or 1.0,
            type=r.relationship_type or "follow"
        )
        for r in rels
    ]

    comm_responses = [
        CommunityResponse(
            id=c.id,
            dataset_id=c.dataset_id,
            community_label_id=c.community_label_id,
            name=name_map.get(c.community_label_id, c.name),
            member_count=c.member_count,
            internal_density=c.internal_density,
            modularity_contribution=c.modularity_contribution,
            top_discussed_topics=c.top_discussed_topics or [],
            color=c.color
        )
        for c in comms
    ]

    total_possible_edges = (len(users) * (len(users) - 1)) / 2 if len(users) > 1 else 1
    density = round(len(edges) / max(1, total_possible_edges), 4)

    return NetworkGraphResponse(
        dataset_id=dataset_id,
        nodes=nodes,
        edges=edges,
        communities=comm_responses,
        modularity=round(sum(c.modularity_contribution for c in comms), 4),
        density=density,
        num_nodes=len(nodes),
        num_edges=len(edges)
    )

@router.get("/{community_id}", response_model=CommunityResponse)
def get_community_detail(community_id: int, db: Session = Depends(get_db)):
    c = db.query(Community).filter(Community.id == community_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Community not found")
    return c

@router.post("/run", response_model=NetworkGraphResponse)
def run_community_detection(
    req: CommunityRunRequest,
    db: Session = Depends(get_db)
):
    ds = db.query(Dataset).filter(Dataset.id == req.dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")

    users = db.query(SocialUser).filter(SocialUser.dataset_id == req.dataset_id).all()
    rels = db.query(UserRelationship).filter(UserRelationship.dataset_id == req.dataset_id).all()
    topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == req.dataset_id).all()
    posts = db.query(SocialPost).filter(SocialPost.dataset_id == req.dataset_id).all()

    topic_name_map = {t.cluster_label_id: t.name for t in topics}
    post_dicts_for_comm = [
        {
            "user_id_str": p.user_id_str,
            "text": p.text,
            "likes": p.likes or 0,
            "topic_cluster_id": p.topic_cluster_id,
            "topic_name": topic_name_map.get(p.topic_cluster_id, "General") if p.topic_cluster_id is not None else "General"
        }
        for p in posts
    ]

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

    res = community_engine.run_community_pipeline(
        user_dicts,
        rel_dicts,
        resolution=req.resolution,
        post_dicts=post_dicts_for_comm
    )

    # Compute top_discussed_topics via CrossAnalyzer
    user_community_map = {n["id"]: n["community_id"] for n in res["nodes"]}
    user_briefs = [
        {"user_id_str": u.user_id_str, "community_id": user_community_map.get(u.user_id_str)}
        for u in users
    ]
    topic_summaries = [
        {
            "cluster_label_id": t.cluster_label_id,
            "name": t.name,
            "color": t.color,
            "is_outlier": t.cluster_label_id == -1,
        }
        for t in topics
    ]
    cross_res = cross_analyzer.analyze_topic_community_relationships(
        user_briefs, post_dicts_for_comm, topic_summaries, res["communities"]
    )
    comm_topics_map = {
        c["id"]: c.get("top_discussed_topics", [])
        for c in cross_res.get("communities", [])
    }

    # Replace communities
    db.query(Community).filter(Community.dataset_id == req.dataset_id).delete()

    created_comms = []
    for c in res["communities"]:
        c_topics = comm_topics_map.get(c["community_label_id"], [])
        c_obj = Community(
            dataset_id=req.dataset_id,
            community_label_id=c["community_label_id"],
            name=c["name"],
            member_count=c["member_count"],
            internal_density=c["internal_density"],
            modularity_contribution=c["modularity_contribution"],
            top_discussed_topics=c_topics,
            color=c["color"]
        )
        db.add(c_obj)
        created_comms.append(c_obj)

    # Update users
    node_map = {n["id"]: n for n in res["nodes"]}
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

    comm_responses = [
        CommunityResponse(
            id=c.id or 0,
            dataset_id=c.dataset_id,
            community_label_id=c.community_label_id,
            name=c.name,
            member_count=c.member_count,
            internal_density=c.internal_density,
            modularity_contribution=c.modularity_contribution,
            top_discussed_topics=c.top_discussed_topics or [],
            color=c.color
        )
        for c in created_comms
    ]

    return NetworkGraphResponse(
        dataset_id=req.dataset_id,
        nodes=[NetworkNode(**n) for n in res["nodes"]],
        edges=[NetworkEdge(**e) for e in res["edges"]],
        communities=comm_responses,
        modularity=res["modularity"],
        density=res["density"],
        num_nodes=res["num_nodes"],
        num_edges=res["num_edges"]
    )


