import asyncio
from datetime import datetime
from typing import Any, Dict, Optional, Tuple

from app.database import SessionLocal
from app.models.dataset import Dataset
from app.models.post import SocialPost
from app.models.user import SocialUser
from app.models.relationship import UserRelationship
from app.models.topic import TopicCluster
from app.ml.preprocessor import clean_social_text
from app.utils.live_ingestion import fetch_live_hn_breaking

SYNC_INTERVAL_SECONDS = 60
MAX_ROLLING_LIVE_POSTS = 420

_sync_lock: Optional[asyncio.Lock] = None
_sync_condition: Optional[asyncio.Condition] = None

sync_state: Dict[str, Any] = {
    "version": 1,
    "status": "idle",
    "interval_seconds": SYNC_INTERVAL_SECONDS,
    "last_synced_at": None,
    "last_new_posts": 0,
    "last_updated_posts": 0,
    "target_dataset_id": None,
    "latest_headline": None,
    "last_error": None,
}


def _get_lock() -> asyncio.Lock:
    global _sync_lock
    if _sync_lock is None:
        _sync_lock = asyncio.Lock()
    return _sync_lock


def _get_condition() -> asyncio.Condition:
    global _sync_condition
    if _sync_condition is None:
        _sync_condition = asyncio.Condition()
    return _sync_condition


async def _notify_listeners() -> None:
    cond = _get_condition()
    async with cond:
        cond.notify_all()


def upsert_live_hn_batch(
    raw_data: Dict[str, Any],
    target_dataset_id: Optional[int] = None,
) -> Tuple[int, int, int, Optional[str]]:
    """
    Synchronously merges fetched HN posts/users/edges into the active real dataset,
    caps rolling history for fast clustering, and re-runs the ML pipeline when new posts arrive.
    """
    from app.api.datasets import execute_full_dataset_pipeline

    db = SessionLocal()
    try:
        ds: Optional[Dataset] = None
        if target_dataset_id is not None:
            ds = (
                db.query(Dataset)
                .filter(Dataset.id == target_dataset_id, Dataset.is_synthetic == False)
                .first()
            )
        if ds is None:
            ds = (
                db.query(Dataset)
                .filter(Dataset.is_synthetic == False)
                .order_by(Dataset.id.desc())
                .first()
            )
        if ds is None:
            ds = Dataset(
                name="Hacker News Live Tech Discourse (Real Data)",
                description="Live real public social discussions & breaking Hacker News (Y Combinator) stories auto-synced in real time.",
                is_synthetic=False,
                num_posts=0,
                num_users=0,
                num_relationships=0,
            )
            db.add(ds)
            db.commit()
            db.refresh(ds)

        existing_users = {
            u.user_id_str: u
            for u in db.query(SocialUser).filter(SocialUser.dataset_id == ds.id).all()
        }
        existing_posts = {
            p.post_id_str: p
            for p in db.query(SocialPost).filter(SocialPost.dataset_id == ds.id).all()
        }
        existing_edges = {
            (r.source_user_id_str, r.target_user_id_str)
            for r in db.query(UserRelationship).filter(UserRelationship.dataset_id == ds.id).all()
        }

        for u in raw_data.get("users", []):
            uid = u["user_id_str"]
            if uid not in existing_users:
                new_u = SocialUser(
                    dataset_id=ds.id,
                    user_id_str=uid,
                    username=u.get("username") or uid,
                    follower_count=u.get("follower_count", 0),
                    following_count=u.get("following_count", 0),
                    community_id=0,
                )
                db.add(new_u)
                existing_users[uid] = new_u

        new_count = 0
        updated_count = 0
        latest_headline: Optional[str] = None

        for p in raw_data.get("posts", []):
            pid = p["post_id_str"]
            if latest_headline is None and p.get("shares", 0) >= 0 and p.get("text"):
                latest_headline = p["text"][:140]

            if pid in existing_posts:
                ep = existing_posts[pid]
                changed = False
                new_likes = int(p.get("likes") or 0)
                new_comments = int(p.get("comments") or 0)
                new_shares = int(p.get("shares") or 0)
                if new_likes != (ep.likes or 0) or new_comments != (ep.comments or 0):
                    ep.likes = max(ep.likes or 0, new_likes)
                    ep.comments = max(ep.comments or 0, new_comments)
                    ep.shares = max(ep.shares or 0, new_shares)
                    changed = True
                if changed:
                    updated_count += 1
            else:
                new_p = SocialPost(
                    dataset_id=ds.id,
                    post_id_str=pid,
                    user_id_str=p["user_id_str"],
                    text=p["text"],
                    cleaned_text=clean_social_text(p["text"]),
                    timestamp=p.get("timestamp") or datetime.utcnow(),
                    likes=int(p.get("likes") or 0),
                    comments=int(p.get("comments") or 0),
                    shares=int(p.get("shares") or 0),
                    is_outlier=False,
                )
                db.add(new_p)
                existing_posts[pid] = new_p
                new_count += 1

        for r in raw_data.get("relationships", []):
            pair = (r["source_user_id_str"], r["target_user_id_str"])
            rev_pair = (r["target_user_id_str"], r["source_user_id_str"])
            if pair not in existing_edges and rev_pair not in existing_edges:
                db.add(UserRelationship(
                    dataset_id=ds.id,
                    source_user_id_str=pair[0],
                    target_user_id_str=pair[1],
                    relationship_type=r.get("relationship_type", "reply"),
                    interaction_weight=float(r.get("interaction_weight", 1.0)),
                ))
                existing_edges.add(pair)

        db.commit()

        # Trim oldest low-engagement posts beyond MAX_ROLLING_LIVE_POSTS so clustering remains fast
        all_ds_posts = (
            db.query(SocialPost)
            .filter(SocialPost.dataset_id == ds.id)
            .order_by(SocialPost.timestamp.desc())
            .all()
        )
        if len(all_ds_posts) > MAX_ROLLING_LIVE_POSTS:
            # Keep the newest posts and top-liked stories; drop oldest low-engagement tail
            excess = len(all_ds_posts) - MAX_ROLLING_LIVE_POSTS
            tail_candidates = sorted(
                all_ds_posts[MAX_ROLLING_LIVE_POSTS // 2:],
                key=lambda x: ((x.likes or 0) + (x.comments or 0) * 2, x.timestamp or datetime.min),
            )
            for victim in tail_candidates[:excess]:
                db.delete(victim)
            db.commit()

        ds.num_posts = db.query(SocialPost).filter(SocialPost.dataset_id == ds.id).count()
        ds.num_users = db.query(SocialUser).filter(SocialUser.dataset_id == ds.id).count()
        ds.num_relationships = db.query(UserRelationship).filter(UserRelationship.dataset_id == ds.id).count()
        db.commit()

        has_topics = db.query(TopicCluster).filter(TopicCluster.dataset_id == ds.id).count() > 0
        if new_count > 0 or not has_topics:
            execute_full_dataset_pipeline(ds.id, db)

        return ds.id, new_count, updated_count, latest_headline
    finally:
        db.close()


async def run_live_sync_once(target_dataset_id: Optional[int] = None) -> Dict[str, Any]:
    """Fetch breaking Y Combinator updates and apply them to the active live dataset."""
    lock = _get_lock()
    async with lock:
        sync_state["status"] = "syncing"
        sync_state["last_error"] = None
        await _notify_listeners()

        try:
            raw_data = await fetch_live_hn_breaking(
                limit_top=22,
                limit_new=10,
                max_comments_per_story=4,
            )
            if not raw_data.get("posts"):
                sync_state["status"] = "idle"
                sync_state["last_synced_at"] = datetime.utcnow().isoformat() + "Z"
                await _notify_listeners()
                return dict(sync_state)

            ds_id, new_count, updated_count, headline = await asyncio.to_thread(
                upsert_live_hn_batch, raw_data, target_dataset_id
            )
            sync_state["target_dataset_id"] = ds_id
            sync_state["last_new_posts"] = new_count
            sync_state["last_updated_posts"] = updated_count
            if headline:
                sync_state["latest_headline"] = headline
            sync_state["last_synced_at"] = datetime.utcnow().isoformat() + "Z"
            if new_count > 0 or updated_count > 0:
                sync_state["version"] += 1
        except Exception as e:
            sync_state["last_error"] = str(e)
        finally:
            sync_state["status"] = "idle"
            await _notify_listeners()

    return dict(sync_state)


async def live_sync_loop() -> None:
    """Continuous background loop syncing fresh Y Combinator stories every 60 seconds."""
    await asyncio.sleep(5)
    while True:
        await run_live_sync_once()
        await asyncio.sleep(SYNC_INTERVAL_SECONDS)


async def wait_for_sync_event(last_seen_version: int, timeout: float = 25.0) -> Dict[str, Any]:
    """Waits until sync_state changes or timeout elapses for Server-Sent Events streaming."""
    if sync_state["version"] != last_seen_version:
        return dict(sync_state)
    cond = _get_condition()
    try:
        async with cond:
            await asyncio.wait_for(cond.wait(), timeout=timeout)
    except asyncio.TimeoutError:
        pass
    return dict(sync_state)
