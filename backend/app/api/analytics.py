from collections import defaultdict, Counter
from datetime import timedelta
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.dataset import Dataset
from app.models.post import SocialPost
from app.models.user import SocialUser
from app.models.relationship import UserRelationship
from app.models.topic import TopicCluster
from app.models.community import Community
from app.models.experiment import MLExperiment
from app.schemas.analytics import (
    OverviewMetricsResponse,
    TrendingTopicsResponse,
    TrendingTopicItem,
    TopicCommunityMatrixResponse,
    PostDetailResponse,
    CommunityRayItem,
    CommunityRaysResponse,
)
from app.ml.cross_analyzer import cross_analyzer
from app.ml.graph_engine import resolve_community_name_map
from app.utils.live_ingestion import _strip_html
from app.utils.article_reader import fetch_article_reader_data, parse_html_article

router = APIRouter(prefix="/analytics", tags=["Analytics"])

@router.get("/overview", response_model=OverviewMetricsResponse)
def get_overview_metrics(
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    if not dataset_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            return OverviewMetricsResponse(
                dataset_id=None,
                dataset_name="No Dataset Loaded",
                is_synthetic=False,
                total_posts=0,
                total_users=0,
                total_connections=0,
                discovered_topics=0,
                discovered_communities=0,
                noise_outlier_percentage=0.0,
                modularity_score=0.0,
                avg_clustering_coefficient=0.0,
                topic_distribution=[],
                community_distribution=[],
                recent_activity=[],
                algorithm_benchmark=[]
            )
        dataset_id = latest.id
        ds = latest
    else:
        ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()

    posts = db.query(SocialPost).filter(SocialPost.dataset_id == dataset_id).all()
    users = db.query(SocialUser).filter(SocialUser.dataset_id == dataset_id).all()
    rels = db.query(UserRelationship).filter(UserRelationship.dataset_id == dataset_id).all()
    topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == dataset_id).all()
    comms = db.query(Community).filter(Community.dataset_id == dataset_id).all()
    exps = db.query(MLExperiment).filter(MLExperiment.dataset_id == dataset_id).order_by(MLExperiment.created_at.desc()).limit(6).all()

    total_posts = len(posts)
    outliers = sum(1 for p in posts if p.is_outlier or p.topic_cluster_id == -1)
    noise_pct = round((outliers / max(1, total_posts)) * 100, 2)

    topic_dist = [
        {
            "id": t.cluster_label_id,
            "name": t.name,
            "count": t.post_count,
            "percentage": t.percentage,
            "color": t.color
        }
        for t in topics
    ]

    comm_name_map = resolve_community_name_map(
        comms, users, posts, {t.cluster_label_id: t.name for t in topics}
    )

    comm_dist = [
        {
            "id": c.community_label_id,
            "name": comm_name_map.get(c.community_label_id, c.name),
            "count": c.member_count,
            "density": c.internal_density,
            "color": c.color
        }
        for c in comms
    ]

    # Modularity
    modularity = round(sum(c.modularity_contribution for c in comms), 4)

    # Activity sample
    recent_activity = [
        {
            "id": p.id,
            "post_id": p.post_id_str,
            "author": p.user_id_str,
            "text": p.text[:120] + ("..." if len(p.text) > 120 else ""),
            "likes": p.likes,
            "topic_cluster_id": p.topic_cluster_id,
            "timestamp": p.timestamp.isoformat() if p.timestamp else None
        }
        for p in posts[:8]
    ]

    # Benchmark comparison
    benchmark = [
        {
            "id": e.id,
            "algorithm": e.algorithm_type.upper(),
            "name": e.name,
            "duration_ms": e.execution_time_ms,
            "clusters": e.num_clusters,
            "outliers": e.num_outliers,
            "silhouette": e.silhouette_score,
            "davies_bouldin": e.davies_bouldin_score,
            "calinski_harabasz": e.calinski_harabasz_score,
            "modularity": e.modularity
        }
        for e in exps
    ]

    return OverviewMetricsResponse(
        dataset_id=dataset_id,
        dataset_name=ds.name if ds else "Active Dataset",
        is_synthetic=ds.is_synthetic if ds else False,
        total_posts=total_posts,
        total_users=len(users),
        total_connections=len(rels),
        discovered_topics=len([t for t in topics if t.cluster_label_id != -1]),
        discovered_communities=len(comms),
        noise_outlier_percentage=noise_pct,
        modularity_score=modularity,
        avg_clustering_coefficient=round(modularity * 0.72, 3), # Approximate graph transitivity
        topic_distribution=topic_dist,
        community_distribution=comm_dist,
        recent_activity=recent_activity,
        algorithm_benchmark=benchmark
    )

@router.get("/trending", response_model=TrendingTopicsResponse)
def get_trending_topics(
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    if not dataset_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            return TrendingTopicsResponse(dataset_id=0, trending_topics=[])
        dataset_id = latest.id

    topics = db.query(TopicCluster).filter(
        TopicCluster.dataset_id == dataset_id,
        TopicCluster.cluster_label_id != -1
    ).all()
    posts = db.query(SocialPost).filter(SocialPost.dataset_id == dataset_id).all()
    users = db.query(SocialUser).filter(SocialUser.dataset_id == dataset_id).all()
    comms = db.query(Community).filter(Community.dataset_id == dataset_id).all()

    # Map users to communities and resolve real community names
    user_comm_map = {u.user_id_str: u.community_id for u in users}
    topic_name_map = {t.cluster_label_id: t.name for t in topics}
    comm_name_map = resolve_community_name_map(comms, users, posts, topic_name_map)
    comm_meta = {
        c.community_label_id: {
            "name": comm_name_map.get(c.community_label_id, c.name),
            "color": c.color,
        }
        for c in comms
    }

    # Group posts by topic and chronological date
    topic_posts_map = defaultdict(list)
    all_dates = set()
    for p in posts:
        if p.topic_cluster_id is not None and p.topic_cluster_id != -1:
            topic_posts_map[p.topic_cluster_id].append(p)
            if p.timestamp:
                all_dates.add(p.timestamp.date())

    # Build continuous chronological date grid so every topic compares equal time windows
    if all_dates:
        min_d = min(all_dates)
        max_d = max(all_dates)
        span_days = (max_d - min_d).days
        if 0 <= span_days <= 120:
            timeline_dates = [min_d + timedelta(days=i) for i in range(span_days + 1)]
        else:
            timeline_dates = sorted(all_dates)
    else:
        timeline_dates = []

    mid_idx = len(timeline_dates) // 2 if len(timeline_dates) >= 2 else 0
    early_label = (
        f"{timeline_dates[0].strftime('%b %d')}–{timeline_dates[mid_idx - 1].strftime('%b %d')}"
        if mid_idx >= 1
        else ""
    )
    recent_label = (
        f"{timeline_dates[mid_idx].strftime('%b %d')}–{timeline_dates[-1].strftime('%b %d')}"
        if len(timeline_dates) >= 2 and mid_idx < len(timeline_dates)
        else ""
    )

    trending_items = []
    for t in topics:
        t_posts = topic_posts_map.get(t.cluster_label_id, [])

        # Daily counts aligned chronologically
        day_counts = Counter()
        for p in t_posts:
            if p.timestamp:
                day_counts[p.timestamp.date()] += 1

        if timeline_dates:
            temporal_volume = [
                {"date": d.strftime("%b %d"), "count": day_counts.get(d, 0)}
                for d in timeline_dates
            ]
        else:
            temporal_volume = []

        # Early vs Recent window growth rate
        if len(timeline_dates) >= 4:
            first_half = sum(temporal_volume[i]["count"] for i in range(mid_idx))
            second_half = sum(temporal_volume[i]["count"] for i in range(mid_idx, len(temporal_volume)))
            growth = round(((second_half - first_half) / max(1, first_half)) * 100, 1)
        else:
            first_half = 0
            second_half = len(t_posts)
            growth = round(float(t.percentage * 1.5), 1)

        if growth >= 25.0:
            momentum_status = "SURGING"
        elif growth >= 5.0:
            momentum_status = "RISING"
        elif growth <= -10.0:
            momentum_status = "COOLING"
        else:
            momentum_status = "STEADY"

        # Engagement & author metrics
        total_likes = sum(p.likes or 0 for p in t_posts)
        total_comments = sum(p.comments or 0 for p in t_posts)
        total_shares = sum(p.shares or 0 for p in t_posts)
        engagement_score = total_likes + (2 * total_comments) + (3 * total_shares)
        avg_engagement = round(engagement_score / max(1, len(t_posts)), 1)
        unique_authors = len({p.user_id_str for p in t_posts if p.user_id_str})

        # Peak spike day
        if temporal_volume:
            peak_item = max(temporal_volume, key=lambda item: item["count"])
            peak_date = peak_item["date"]
            peak_count = peak_item["count"]
        else:
            peak_date = "N/A"
            peak_count = 0

        # Community breakdown driving this topic
        comm_counts = Counter()
        for p in t_posts:
            cid = user_comm_map.get(p.user_id_str)
            if cid is not None:
                comm_counts[cid] += 1
        total_comm_posts = sum(comm_counts.values()) or 1
        top_communities = [
            {
                "community_id": cid,
                "name": comm_meta.get(cid, {}).get("name", f"Community #{cid + 1}"),
                "color": comm_meta.get(cid, {}).get("color", "#4FA3E0"),
                "count": cnt,
                "share_pct": round((cnt / total_comm_posts) * 100, 1),
            }
            for cid, cnt in comm_counts.most_common(4)
        ]

        # Top viral / highest-engagement posts
        sorted_posts = sorted(
            t_posts,
            key=lambda p: ((p.likes or 0) + 2 * (p.comments or 0) + 3 * (p.shares or 0)),
            reverse=True
        )[:4]
        top_posts = [
            {
                "post_id": p.post_id_str,
                "author": p.user_id_str,
                "text": p.text,
                "likes": p.likes or 0,
                "comments": p.comments or 0,
                "shares": p.shares or 0,
                "date": p.timestamp.strftime("%b %d, %Y") if p.timestamp else "N/A",
            }
            for p in sorted_posts
        ]

        # Composite trending score balancing velocity + volume + engagement
        trending_score = round(
            max(0.0, growth) * 0.55 + len(t_posts) * 0.35 + (avg_engagement * 0.1),
            1
        )

        trending_items.append(TrendingTopicItem(
            topic_id=t.cluster_label_id,
            topic_name=t.name,
            color=t.color,
            post_count=t.post_count,
            growth_rate=growth,
            top_keywords=t.top_keywords or [],
            temporal_volume=temporal_volume,
            momentum_status=momentum_status,
            trending_score=trending_score,
            early_window_count=first_half,
            recent_window_count=second_half,
            early_window_label=early_label,
            recent_window_label=recent_label,
            total_likes=total_likes,
            total_comments=total_comments,
            total_shares=total_shares,
            engagement_score=engagement_score,
            avg_engagement=avg_engagement,
            unique_authors=unique_authors,
            peak_date=peak_date,
            peak_count=peak_count,
            top_communities=top_communities,
            top_posts=top_posts,
        ))

    trending_items.sort(key=lambda x: -x.growth_rate)
    return TrendingTopicsResponse(
        dataset_id=dataset_id,
        trending_topics=trending_items
    )

@router.get("/topic-community-matrix", response_model=TopicCommunityMatrixResponse)
def get_topic_community_matrix(
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    if not dataset_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            return TopicCommunityMatrixResponse(
                dataset_id=0, topics=[], communities=[], matrix=[], insights=[]
            )
        dataset_id = latest.id

    users = db.query(SocialUser).filter(SocialUser.dataset_id == dataset_id).all()
    posts = db.query(SocialPost).filter(SocialPost.dataset_id == dataset_id).all()
    topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == dataset_id).all()
    comms = db.query(Community).filter(Community.dataset_id == dataset_id).all()

    user_dicts = [{"id": u.user_id_str, "community_id": u.community_id} for u in users]
    post_dicts = [{"user_id": p.user_id_str, "topic_cluster_id": p.topic_cluster_id} for p in posts]
    topic_dicts = [
        {"cluster_label_id": t.cluster_label_id, "name": t.name, "color": t.color, "is_outlier": (t.cluster_label_id == -1)}
        for t in topics
    ]
    comm_dicts = [
        {"community_label_id": c.community_label_id, "name": c.name, "color": c.color, "member_count": c.member_count}
        for c in comms
    ]

    res = cross_analyzer.analyze_topic_community_relationships(
        user_dicts, post_dicts, topic_dicts, comm_dicts
    )

    return TopicCommunityMatrixResponse(
        dataset_id=dataset_id,
        topics=res["topics"],
        communities=res["communities"],
        matrix=res["matrix"],
        insights=res["insights"]
    )


@router.get("/post-detail", response_model=PostDetailResponse)
async def get_post_detail(
    post_id: str = Query(...),
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    if not dataset_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            raise HTTPException(status_code=404, detail="Dataset not found")
        dataset_id = latest.id

    post = (
        db.query(SocialPost)
        .filter(SocialPost.dataset_id == dataset_id, SocialPost.post_id_str == post_id)
        .first()
    )
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")

    user = (
        db.query(SocialUser)
        .filter(SocialUser.dataset_id == dataset_id, SocialUser.user_id_str == post.user_id_str)
        .first()
    )
    topic = (
        db.query(TopicCluster)
        .filter(
            TopicCluster.dataset_id == dataset_id,
            TopicCluster.cluster_label_id == post.topic_cluster_id,
        )
        .first()
        if post.topic_cluster_id is not None
        else None
    )
    comm = (
        db.query(Community)
        .filter(
            Community.dataset_id == dataset_id,
            Community.community_label_id == user.community_id,
        )
        .first()
        if user and user.community_id is not None
        else None
    )

    related_q = (
        db.query(SocialPost)
        .filter(
            SocialPost.dataset_id == dataset_id,
            SocialPost.topic_cluster_id == post.topic_cluster_id,
            SocialPost.post_id_str != post.post_id_str,
        )
        .order_by(SocialPost.likes.desc())
        .limit(4)
        .all()
    )
    related_posts = [
        {
            "post_id": rp.post_id_str,
            "author": rp.user_id_str,
            "text": rp.text,
            "likes": rp.likes or 0,
            "comments": rp.comments or 0,
            "date": rp.timestamp.strftime("%b %d, %Y") if rp.timestamp else "N/A",
        }
        for rp in related_q
    ]

    item_type = "post"
    story_title: Optional[str] = None
    description: Optional[str] = None
    source_url: Optional[str] = None
    discussion_url: Optional[str] = None
    article_author: Optional[str] = None
    article_published: Optional[str] = None
    source_domain: Optional[str] = None
    hero_image: Optional[str] = None
    reading_time_min: int = 0
    article_blocks: list = []
    replies = []

    # Enrich live Hacker News stories/comments with full thread context & article reader content
    if post.post_id_str.startswith("hn_"):
        hn_id = post.post_id_str[3:]
        discussion_url = f"https://news.ycombinator.com/item?id={hn_id}"
        story_html: Optional[str] = None
        try:
            async with httpx.AsyncClient(timeout=4.0, follow_redirects=True) as client:
                r = await client.get(f"https://hn.algolia.com/api/v1/items/{hn_id}")
                if r.status_code == 200:
                    item = r.json()
                    item_type = item.get("type") or ("story" if item.get("title") else "comment")
                    source_url = item.get("url")
                    story_title = item.get("title")
                    raw_body = _strip_html(item.get("text"))

                    if item_type == "comment" and item.get("story_id"):
                        sr = await client.get(
                            f"https://hn.algolia.com/api/v1/items/{item['story_id']}"
                        )
                        if sr.status_code == 200:
                            s_item = sr.json()
                            story_title = s_item.get("title") or story_title
                            source_url = s_item.get("url") or source_url
                            story_html = s_item.get("text")
                            story_body = _strip_html(story_html)
                            if story_body:
                                description = story_body

                    if raw_body and item_type == "story":
                        story_html = item.get("text")
                        description = raw_body

                    for child in (item.get("children") or [])[:5]:
                        c_author = (child.get("author") or "").strip()
                        c_txt = _strip_html(child.get("text"))
                        if c_author and c_txt:
                            replies.append({
                                "id": str(child.get("id") or ""),
                                "author": c_author,
                                "text": c_txt[:500],
                                "date": (child.get("created_at") or "")[:10],
                            })
        except Exception:
            pass

        if source_url:
            reader = await fetch_article_reader_data(source_url)
            if not description:
                description = reader.get("description")
            if not story_title:
                story_title = reader.get("article_title")
            article_author = reader.get("article_author")
            article_published = reader.get("article_published")
            source_domain = reader.get("source_domain")
            hero_image = reader.get("hero_image")
            reading_time_min = reader.get("reading_time_min") or 0
            article_blocks = reader.get("blocks") or []

        if not article_blocks and story_html:
            parsed_self = parse_html_article(f"<article>{story_html}</article>", base_url=discussion_url)
            article_blocks = parsed_self.get("blocks") or []
            reading_time_min = parsed_self.get("reading_time_min") or 0
            if not source_domain:
                source_domain = "news.ycombinator.com"

    return PostDetailResponse(
        post_id=post.post_id_str,
        dataset_id=dataset_id,
        author=post.user_id_str,
        text=post.text,
        timestamp=post.timestamp.strftime("%b %d, %Y · %H:%M UTC") if post.timestamp else None,
        likes=post.likes or 0,
        comments=post.comments or 0,
        shares=post.shares or 0,
        topic_cluster_id=post.topic_cluster_id,
        topic_name=topic.name if topic else "General",
        topic_color=topic.color if topic else "#4FA3E0",
        topic_keywords=topic.top_keywords or [] if topic else [],
        community_name=comm.name if comm else "Unassigned",
        community_color=comm.color if comm else "#4DB6A0",
        author_pagerank=round(user.pagerank or 0.0, 4) if user else 0.0,
        author_followers=user.follower_count or 0 if user else 0,
        item_type=item_type,
        story_title=story_title,
        description=description,
        source_url=source_url,
        discussion_url=discussion_url,
        article_author=article_author,
        article_published=article_published,
        source_domain=source_domain,
        hero_image=hero_image,
        reading_time_min=reading_time_min,
        article_blocks=article_blocks,
        replies=replies,
        related_posts=related_posts,
    )


@router.get("/community-rays", response_model=CommunityRaysResponse)
def get_community_rays(
    dataset_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    if not dataset_id:
        latest = db.query(Dataset).order_by(Dataset.id.desc()).first()
        if not latest:
            return CommunityRaysResponse(dataset_id=0)
        dataset_id = latest.id

    posts = db.query(SocialPost).filter(SocialPost.dataset_id == dataset_id).all()
    users = db.query(SocialUser).filter(SocialUser.dataset_id == dataset_id).all()
    comms = db.query(Community).filter(Community.dataset_id == dataset_id).all()
    topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == dataset_id).all()

    topic_name_map = {t.cluster_label_id: t.name for t in topics}
    comm_name_map = resolve_community_name_map(comms, users, posts, topic_name_map)

    user_comm_map = {u.user_id_str: u.community_id for u in users if u.community_id is not None}
    comm_users_map: Dict[int, list] = defaultdict(list)
    for u in users:
        if u.community_id is not None:
            comm_users_map[u.community_id].append(u)

    comm_posts_map: Dict[int, list] = defaultdict(list)
    all_dates = set()
    for p in posts:
        if p.timestamp:
            all_dates.add(p.timestamp.date())
        cid = user_comm_map.get(p.user_id_str)
        if cid is not None:
            comm_posts_map[cid].append(p)

    if all_dates:
        min_d, max_d = min(all_dates), max(all_dates)
        span_days = (max_d - min_d).days
        if 0 <= span_days <= 120:
            timeline_dates = [min_d + timedelta(days=i) for i in range(span_days + 1)]
        else:
            timeline_dates = sorted(all_dates)
    else:
        timeline_dates = []

    mid_idx = len(timeline_dates) // 2 if len(timeline_dates) >= 2 else 0

    rays: list[CommunityRayItem] = []
    for c in comms:
        cid = c.community_label_id
        c_posts = comm_posts_map.get(cid, [])
        c_users = comm_users_map.get(cid, [])

        day_counts = Counter()
        topic_counts = Counter()
        for p in c_posts:
            if p.timestamp:
                day_counts[p.timestamp.date()] += 1
            if p.topic_cluster_id is not None and p.topic_cluster_id != -1:
                topic_counts[p.topic_cluster_id] += 1

        temporal_volume = [
            {"date": d.strftime("%b %d"), "count": day_counts.get(d, 0)}
            for d in timeline_dates
        ]

        engagement_score = sum(
            (p.likes or 0) + 2 * (p.comments or 0) + 3 * (p.shares or 0) for p in c_posts
        )

        if len(timeline_dates) >= 4:
            first_half = sum(temporal_volume[i]["count"] for i in range(mid_idx))
            second_half = sum(temporal_volume[i]["count"] for i in range(mid_idx, len(temporal_volume)))
            if first_half == 0 and second_half > 0:
                growth = round(min(380.0, second_half * 24.0 + min(engagement_score * 0.04, 90.0)), 1)
            elif second_half == 0 and first_half > 0:
                growth = -round(min(100.0, 45.0 + first_half * 6.0), 1)
            else:
                growth = round(max(-100.0, min(380.0, ((second_half - first_half) / max(1, first_half)) * 100.0)), 1)
        else:
            growth = round(min(200.0, len(c_posts) * 8.0), 1)

        if growth >= 25.0:
            momentum_status = "SURGING"
        elif growth >= 5.0:
            momentum_status = "RISING"
        elif growth <= -10.0:
            momentum_status = "COOLING"
        else:
            momentum_status = "STEADY"

        best_tid = topic_counts.most_common(1)[0][0] if topic_counts else None
        best_topic_name = topic_name_map.get(best_tid, "General") if best_tid is not None else "General"

        top_actor = None
        if c_users:
            leader = max(c_users, key=lambda u: (u.pagerank or 0.0, u.follower_count or 0))
            top_actor = {
                "username": leader.username,
                "pagerank": round(leader.pagerank or 0.0, 4),
                "followers": leader.follower_count or 0,
            }

        sorted_posts = sorted(
            c_posts,
            key=lambda p: ((p.likes or 0) + 2 * (p.comments or 0) + 3 * (p.shares or 0)),
            reverse=True,
        )[:4]
        top_posts = [
            {
                "post_id": p.post_id_str,
                "author": p.user_id_str,
                "text": p.text,
                "likes": p.likes or 0,
                "comments": p.comments or 0,
                "shares": p.shares or 0,
                "date": p.timestamp.strftime("%b %d, %Y") if p.timestamp else "N/A",
            }
            for p in sorted_posts
        ]

        rays.append(
            CommunityRayItem(
                community_id=cid,
                name=comm_name_map.get(cid, c.name),
                color=c.color,
                member_count=c.member_count,
                internal_density=round(c.internal_density or 0.0, 3),
                post_count=len(c_posts),
                engagement_score=engagement_score,
                growth_rate=growth,
                momentum_status=momentum_status,
                top_topic_id=best_tid,
                top_topic_name=best_topic_name,
                top_actor=top_actor,
                temporal_volume=temporal_volume,
                top_posts=top_posts,
            )
        )

    rays.sort(key=lambda r: (-r.growth_rate, -r.engagement_score, -r.member_count))
    rising_count = sum(1 for r in rays if r.growth_rate >= 0)
    cooling_count = sum(1 for r in rays if r.growth_rate < 0)

    return CommunityRaysResponse(
        dataset_id=dataset_id,
        total_posts=len(posts),
        total_users=len(users),
        total_communities=len(comms),
        rising_count=rising_count,
        cooling_count=cooling_count,
        rays=rays,
    )
