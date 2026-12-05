import asyncio
import html
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import httpx


_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


def _strip_html(raw: Optional[str]) -> str:
    if not raw:
        return ""
    text = html.unescape(raw)
    # Replace paragraph / break tags with spaces before stripping
    text = re.sub(r"</?(p|br|div|li)[^>]*>", " ", text, flags=re.IGNORECASE)
    text = _TAG_RE.sub("", text)
    return _WS_RE.sub(" ", text).strip()


def _parse_iso_dt(raw: Optional[str]) -> datetime:
    if not raw:
        return datetime.utcnow()
    try:
        cleaned = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is not None:
            dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
        return dt
    except Exception:
        return datetime.utcnow()


async def fetch_live_hackernews_dataset(
    query: str = "",
    days_back: int = 28,
    max_posts: int = 350,
) -> Dict[str, Any]:
    """
    Fetches real public Hacker News stories and threaded comments via Algolia HN API
    spanning `days_back` days, returning real posts, real author handles, real timestamps,
    real engagement points, and real user-to-user reply edges.
    """
    now_ts = int(time.time())
    num_windows = 14
    window_sec = max(1, (days_back * 86400) // num_windows)

    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
        # 1. Fetch real stories spread evenly across `days_back` days
        story_tasks = []
        for w in range(num_windows):
            end_ts = now_ts - w * window_sec
            start_ts = end_ts - window_sec
            params: Dict[str, Any] = {
                "tags": "story",
                "numericFilters": f"created_at_i>{start_ts},created_at_i<={end_ts},points>25",
                "hitsPerPage": 6,
            }
            if query.strip():
                params["query"] = query.strip()
            story_tasks.append(
                client.get("https://hn.algolia.com/api/v1/search_by_date", params=params)
            )

        responses = await asyncio.gather(*story_tasks, return_exceptions=True)

        stories_by_id: Dict[str, Dict[str, Any]] = {}
        for resp in responses:
            if isinstance(resp, Exception) or resp.status_code != 200:
                continue
            for hit in resp.json().get("hits", []):
                oid = str(hit.get("objectID") or "")
                title = (hit.get("title") or "").strip()
                author = (hit.get("author") or "").strip()
                if not oid or not title or not author:
                    continue
                stories_by_id[oid] = hit

        # Cap stories to ~26 rich discussions so each thread yields dense reply communities
        selected_stories = sorted(
            stories_by_id.values(),
            key=lambda s: int(s.get("num_comments") or 0),
            reverse=True,
        )[:26]

        # 2. Fetch full discussion trees concurrently to get real replies & interactions
        item_tasks = [
            client.get(f"https://hn.algolia.com/api/v1/items/{s['objectID']}")
            for s in selected_stories
        ]
        item_responses = await asyncio.gather(*item_tasks, return_exceptions=True)

    story_hit_map = {str(s["objectID"]): s for s in selected_stories}
    return _extract_posts_users_edges(
        item_responses=item_responses,
        story_hit_map=story_hit_map,
        max_posts=max_posts,
        max_comments_per_story=12,
    )


async def fetch_live_hn_breaking(
    limit_top: int = 20,
    limit_new: int = 10,
    max_comments_per_story: int = 4,
) -> Dict[str, Any]:
    """
    Fetches the latest live front-page and breaking newest stories directly from
    Y Combinator's Firebase + Algolia real-time APIs (including newly posted items
    with low initial scores) so new YC posts reflect immediately.
    """
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        top_res, new_res = await asyncio.gather(
            client.get("https://hacker-news.firebaseio.com/v0/topstories.json"),
            client.get("https://hacker-news.firebaseio.com/v0/newstories.json"),
            return_exceptions=True,
        )

        ordered_ids: List[str] = []
        seen_ids = set()
        if not isinstance(top_res, Exception) and top_res.status_code == 200:
            for sid in (top_res.json() or [])[:limit_top]:
                s = str(sid)
                if s not in seen_ids:
                    seen_ids.add(s)
                    ordered_ids.append(s)
        if not isinstance(new_res, Exception) and new_res.status_code == 200:
            for sid in (new_res.json() or [])[:limit_new]:
                s = str(sid)
                if s not in seen_ids:
                    seen_ids.add(s)
                    ordered_ids.append(s)

        if not ordered_ids:
            return {"users": [], "relationships": [], "posts": []}

        item_responses = await asyncio.gather(
            *[client.get(f"https://hn.algolia.com/api/v1/items/{sid}") for sid in ordered_ids],
            return_exceptions=True,
        )

    return _extract_posts_users_edges(
        item_responses=item_responses,
        story_hit_map={},
        max_posts=limit_top * (1 + max_comments_per_story) + limit_new * 2,
        max_comments_per_story=max_comments_per_story,
    )


def _extract_posts_users_edges(
    item_responses: List[Any],
    story_hit_map: Optional[Dict[str, Dict[str, Any]]] = None,
    max_posts: int = 350,
    max_comments_per_story: int = 12,
) -> Dict[str, Any]:
    posts: List[Dict[str, Any]] = []
    seen_post_ids = set()
    user_stats: Dict[str, Dict[str, int]] = {}
    edge_weights: Dict[Tuple[str, str], float] = {}
    story_hit_map = story_hit_map or {}

    def _ensure_user(username: str):
        if username not in user_stats:
            user_stats[username] = {"points": 0, "replies_received": 0, "posts_count": 0}

    def _add_edge(src: str, tgt: str, weight: float):
        if not src or not tgt or src == tgt:
            return
        key = (src, tgt) if src < tgt else (tgt, src)
        edge_weights[key] = edge_weights.get(key, 0.0) + weight

    for resp in item_responses:
        if isinstance(resp, Exception) or resp.status_code != 200:
            continue
        item = resp.json()
        sid = str(item.get("id") or "")
        story_author = (item.get("author") or "").strip()
        title = (item.get("title") or "").strip()
        if not sid or not title or not story_author:
            continue

        hit = story_hit_map.get(sid, {})
        story_points = int(item.get("points") or hit.get("points") or 1)
        children = item.get("children") or []
        story_num_comments = int(hit.get("num_comments") or len(children))
        story_body = _strip_html(item.get("text"))
        story_full_text = f"{title}. {story_body}" if story_body else title
        story_dt = _parse_iso_dt(item.get("created_at") or hit.get("created_at"))

        if f"hn_{sid}" not in seen_post_ids:
            seen_post_ids.add(f"hn_{sid}")
            _ensure_user(story_author)
            user_stats[story_author]["points"] += story_points
            user_stats[story_author]["posts_count"] += 1

            posts.append({
                "post_id_str": f"hn_{sid}",
                "user_id_str": story_author,
                "text": story_full_text[:1200],
                "timestamp": story_dt,
                "likes": story_points,
                "comments": story_num_comments,
                "shares": max(0, story_num_comments // 4),
                "is_outlier": False,
            })

        # Walk top 3 levels of real comments
        collected_for_story = 0
        story_participants = [story_author]

        def _walk_comments(nodes: List[Dict[str, Any]], parent_author: str, depth: int):
            nonlocal collected_for_story
            if depth > 3 or collected_for_story >= max_comments_per_story or len(posts) >= max_posts:
                return
            for child in nodes:
                if collected_for_story >= max_comments_per_story or len(posts) >= max_posts:
                    break
                cid = str(child.get("id") or "")
                c_author = (child.get("author") or "").strip()
                c_text = _strip_html(child.get("text"))
                if not cid or not c_author or len(c_text) < 50:
                    continue

                pid = f"hn_{cid}"
                if pid in seen_post_ids:
                    continue
                seen_post_ids.add(pid)

                _ensure_user(c_author)
                _ensure_user(parent_author)
                user_stats[c_author]["posts_count"] += 1
                user_stats[parent_author]["replies_received"] += 1

                _add_edge(c_author, parent_author, 2.0 if parent_author != story_author else 1.5)
                if parent_author != story_author:
                    _add_edge(c_author, story_author, 1.0)
                if story_participants and story_participants[-1] != c_author:
                    _add_edge(c_author, story_participants[-1], 0.5)
                story_participants.append(c_author)

                sub_children = child.get("children") or []
                c_dt = _parse_iso_dt(child.get("created_at"))
                posts.append({
                    "post_id_str": pid,
                    "user_id_str": c_author,
                    "text": c_text[:1000],
                    "timestamp": c_dt,
                    "likes": max(1, len(sub_children) * 3 + (story_points // 25)),
                    "comments": len(sub_children),
                    "shares": 0,
                    "is_outlier": False,
                })
                collected_for_story += 1

                if sub_children:
                    _walk_comments(sub_children, c_author, depth + 1)

        _walk_comments(children, story_author, 1)
        if len(posts) >= max_posts:
            break

    active_uids = {p["user_id_str"] for p in posts}
    for src, tgt in list(edge_weights.keys()):
        if src not in active_uids or tgt not in active_uids:
            del edge_weights[(src, tgt)]

    following_counts: Dict[str, int] = {}
    for src, tgt in edge_weights:
        following_counts[src] = following_counts.get(src, 0) + 1
        following_counts[tgt] = following_counts.get(tgt, 0) + 1

    users = [
        {
            "user_id_str": uid,
            "username": uid,
            "follower_count": max(
                user_stats[uid]["points"],
                user_stats[uid]["replies_received"] * 5,
            ),
            "following_count": following_counts.get(uid, 0),
        }
        for uid in sorted(active_uids)
    ]

    relationships = [
        {
            "source_user_id_str": src,
            "target_user_id_str": tgt,
            "relationship_type": "reply",
            "interaction_weight": round(wt, 2),
        }
        for (src, tgt), wt in edge_weights.items()
    ]

    return {
        "users": users,
        "relationships": relationships,
        "posts": posts,
    }
