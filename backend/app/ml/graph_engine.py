import math
import re
import time
import networkx as nx
import community as community_louvain
from collections import Counter
from typing import List, Dict, Any, Tuple, Optional
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

COMMUNITY_COLORS = [
    "#4FA3E0", # Ion Blue
    "#E8A33D", # Amber
    "#4DB6A0", # Teal
    "#D96C75", # Rose
    "#9B8AE0", # Violet
    "#C2CF6B", # Lime
    "#5B6678", # Desaturated Grey (Noise/Outliers)
]

_FILLER_TERMS = set(ENGLISH_STOP_WORDS) | {
    "just", "like", "new", "make", "really", "dont", "still", "think", "way",
    "lot", "yes", "ask", "show", "tell", "launch", "joint", "statement",
    "transition", "claim", "scientists", "cause", "hits", "record", "high",
    "hours", "old", "using", "used", "people", "things", "good", "bad", "need",
}


def derive_community_name(
    comm_id: int,
    member_posts: List[Tuple[int, str, str]],
) -> str:
    """
    Derives a human-readable topic/headline name for a community from its members'
    highest-engagement posts, falling back to topic titles if text is absent.
    member_posts: list of (likes, text, topic_name)
    """
    if not member_posts:
        return f"Cluster #{comm_id + 1}"

    ordered = sorted(member_posts, key=lambda x: -x[0])
    # Prefer the top story-like post (longer/higher engagement, avoiding short conversational replies)
    top_likes, top_text, top_topic = ordered[0]
    cleaned = re.sub(r"^(?:Ask HN|Show HN|Tell HN|Launch HN)\s*:\s*", "", (top_text or "").strip(), flags=re.I)
    cleaned = re.sub(r"\s*\((?:19|20)\d{2}\)\s*", " ", cleaned)
    first_clause = re.split(r"[.?!;\n]", cleaned)[0].strip(" \"'“”`")

    # If colon-prefixed title like "XNU Linux: Full OS X..." keep concise core
    if ":" in first_clause and len(first_clause.split(":")[0]) >= 6:
        prefix = first_clause.split(":")[0].strip()
        if 1 <= len(prefix.split()) <= 4 and len(prefix) <= 32:
            return prefix

    words = first_clause.split()
    if 1 <= len(words) <= 4 and len(first_clause) <= 32:
        return first_clause

    sig: List[str] = []
    for w in words:
        tok = w.strip(",:()[]\"'“”")
        low = tok.lower()
        if len(tok) <= 1 or tok.isdigit() or low in _FILLER_TERMS:
            continue
        sig.append(tok)

    if len(sig) >= 2:
        # Prefer technical terms near the subject/end if headline started with fluff
        label = " ".join(sig[:3])
        return label[:32].rstrip()

    if top_topic and not top_topic.lower().startswith("noise") and top_topic != "General":
        clean_topic = re.sub(r"^Topic #\d+:\s*", "", top_topic).strip()
        return clean_topic[:32]

    return f"Cluster #{comm_id + 1}"


def resolve_community_name_map(
    comms: List[Any],
    users: List[Any],
    posts: List[Any],
    topic_name_map: Optional[Dict[int, str]] = None,
) -> Dict[int, str]:
    """
    Resolves unique, human-readable names for persisted Community records when stored
    names are generic placeholders like 'Community #N'.
    """
    topic_name_map = topic_name_map or {}
    user_comm_map = {
        u.user_id_str: (u.community_id if u.community_id is not None else 0)
        for u in users
    }
    comm_posts_lookup: Dict[int, List[Tuple[int, str, str]]] = {}
    for p in posts:
        cid = user_comm_map.get(p.user_id_str)
        if cid is not None:
            t_name = (
                topic_name_map.get(p.topic_cluster_id, "General")
                if p.topic_cluster_id is not None
                else "General"
            )
            comm_posts_lookup.setdefault(cid, []).append(
                (p.likes or 0, p.text or "", t_name)
            )

    name_map: Dict[int, str] = {}
    used_names: set[str] = set()
    for c in sorted(comms, key=lambda x: -(x.member_count or 0)):
        stored = c.name or ""
        if stored.startswith("Community #") or not stored.strip():
            candidate = derive_community_name(
                c.community_label_id,
                comm_posts_lookup.get(c.community_label_id, []),
            )
        else:
            candidate = stored
        resolved = (
            candidate
            if candidate not in used_names
            else f"{candidate} ({c.community_label_id + 1})"
        )
        used_names.add(resolved)
        name_map[c.community_label_id] = resolved
    return name_map


class CommunityEngine:
    def run_community_pipeline(
        self,
        users: List[Dict[str, Any]],
        relationships: List[Dict[str, Any]],
        resolution: float = 1.0,
        post_dicts: Optional[List[Dict[str, Any]]] = None
    ) -> Dict[str, Any]:
        """
        Executes end-to-end Social Community Discovery pipeline:
        - Builds weighted NetworkX graph
        - Runs Louvain community detection with modularity optimization
        - Computes Degree Centrality, Betweenness Centrality, and PageRank
        - Computes 3D Spring Layout coordinates for Three.js network rendering
        - Returns node properties, edge lists, community stats, and graph modularity
        """
        start_time = time.time()

        # 1. Build Undirected Graph for Louvain
        G = nx.Graph()

        # Add all nodes
        for u in users:
            u_id = u["user_id_str"]
            G.add_node(
                u_id,
                username=u.get("username", u_id),
                followers=u.get("follower_count", 0),
                following=u.get("following_count", 0)
            )

        # Add edges
        for r in relationships:
            src = r["source_user_id_str"]
            tgt = r["target_user_id_str"]
            wt = float(r.get("interaction_weight", 1.0))
            if G.has_edge(src, tgt):
                G[src][tgt]["weight"] += wt
            else:
                G.add_edge(src, tgt, weight=wt, rel_type=r.get("relationship_type", "follow"))

        num_nodes = G.number_of_nodes()
        num_edges = G.number_of_edges()

        if num_nodes == 0:
            return {
                "nodes": [],
                "edges": [],
                "communities": [],
                "modularity": 0.0,
                "density": 0.0,
                "duration_ms": 0.0
            }

        # 2. Compute Louvain Partition & Modularity
        try:
            partition = community_louvain.best_partition(G, resolution=resolution, weight="weight", random_state=42)
            modularity = float(community_louvain.modularity(partition, G, weight="weight"))
        except Exception as e:
            print(f"[CommunityEngine] Louvain error: {e}. Fallback to single partition.")
            partition = {n: 0 for n in G.nodes()}
            modularity = 0.0

        # 3. Compute Network Centrality Metrics
        deg_centrality = nx.degree_centrality(G)

        # Approximate betweenness centrality for performance
        k_samples = min(num_nodes, 80)
        between_centrality = nx.betweenness_centrality(G, k=k_samples, weight="weight", seed=42)

        try:
            pagerank = nx.pagerank(G, weight="weight", alpha=0.85)
        except Exception:
            pagerank = {n: 1.0 / max(1, num_nodes) for n in G.nodes()}

        density = float(nx.density(G))

        # Compute per-user primary topic from post_dicts
        user_primary_topic: Dict[str, str] = {}
        if post_dicts:
            user_topic_counts: Dict[str, Counter] = {}
            for p in post_dicts:
                uid = p.get("user_id_str")
                tid = p.get("topic_cluster_id")
                tname = p.get("topic_name", "General")
                if uid is not None and tid is not None and tid != -1:
                    user_topic_counts.setdefault(uid, Counter())
                    user_topic_counts[uid][tname] += 1
            for uid, counter in user_topic_counts.items():
                if counter:
                    user_primary_topic[uid] = counter.most_common(1)[0][0]

        # 4. Aggregate Community Stats & Build Real Names
        community_members: Dict[int, List[str]] = {}
        for node_id, comm_id in partition.items():
            community_members.setdefault(comm_id, []).append(node_id)

        user_posts_lookup: Dict[str, List[Tuple[int, str, str]]] = {}
        if post_dicts:
            for p in post_dicts:
                uid = p.get("user_id_str")
                if uid:
                    user_posts_lookup.setdefault(uid, []).append((
                        int(p.get("likes") or 0),
                        str(p.get("text") or ""),
                        str(p.get("topic_name") or "General"),
                    ))

        sorted_comms = sorted(community_members.items(), key=lambda x: -len(x[1]))

        # Assign distinct 3D Fibonacci-sphere constellation centers per community so
        # disconnected or sparse clusters never overlap at the origin, with local spring layouts inside.
        pos_3d: Dict[str, List[float]] = {}
        num_comms = max(1, len(sorted_comms))
        golden_angle = math.pi * (3.0 - math.sqrt(5.0))
        community_names: Dict[int, str] = {}
        used_names: set[str] = set()

        for rank_idx, (comm_id, members) in enumerate(sorted_comms):
            c_posts: List[Tuple[int, str, str]] = []
            for m in members:
                c_posts.extend(user_posts_lookup.get(m, []))
            raw_name = derive_community_name(comm_id, c_posts)
            unique_name = raw_name if raw_name not in used_names else f"{raw_name} ({comm_id + 1})"
            used_names.add(unique_name)
            community_names[comm_id] = unique_name

            # Radial shell placement: major communities sit cleanly in inner/mid 3D shell, smaller ones orbit outward
            if num_comms == 1:
                cx, cy, cz = 0.0, 0.0, 0.0
            else:
                y_norm = 1.0 - (rank_idx / max(1, num_comms - 1)) * 2.0
                r_plane = math.sqrt(max(0.0, 1.0 - y_norm * y_norm))
                theta = golden_angle * rank_idx
                shell_radius = 0.42 + min(0.55, rank_idx * 0.015)
                cx = math.cos(theta) * r_plane * shell_radius
                cy = y_norm * shell_radius * 0.8
                cz = math.sin(theta) * r_plane * shell_radius

            subG = G.subgraph(members)
            try:
                local_pos = (
                    nx.spring_layout(subG, dim=3, k=0.6, iterations=35, seed=42)
                    if len(members) > 1
                    else {members[0]: [0.0, 0.0, 0.0]}
                )
            except Exception:
                local_pos = {m: [0.0, 0.0, 0.0] for m in members}

            spread = min(0.26, 0.08 + math.sqrt(len(members)) * 0.025)
            for m in members:
                lp = local_pos.get(m, [0.0, 0.0, 0.0])
                pos_3d[m] = [
                    cx + float(lp[0]) * spread,
                    cy + float(lp[1]) * spread,
                    cz + float(lp[2]) * spread,
                ]

        community_summaries = []
        for comm_id, members in sorted_comms:
            color = COMMUNITY_COLORS[comm_id % len(COMMUNITY_COLORS)]
            subG = G.subgraph(members)
            internal_density = float(nx.density(subG)) if len(members) > 1 else 1.0

            community_summaries.append({
                "community_label_id": comm_id,
                "name": community_names.get(comm_id, f"Cluster #{comm_id + 1}"),
                "member_count": len(members),
                "internal_density": round(internal_density, 3),
                "modularity_contribution": round(modularity / max(1, len(community_members)), 4),
                "color": color,
                "top_discussed_topics": [] # Populated by cross-analyzer
            })

        # 6. Format Node and Edge Payloads
        node_payloads = []
        for n in G.nodes():
            comm_id = partition.get(n, 0)
            coords = pos_3d.get(n, [0.0, 0.0, 0.0])
            color = COMMUNITY_COLORS[comm_id % len(COMMUNITY_COLORS)]
            node_payloads.append({
                "id": n,
                "username": G.nodes[n].get("username", n),
                "community_id": comm_id,
                "community_name": community_names.get(comm_id, f"Cluster #{comm_id + 1}"),
                "color": color,
                "degree": round(float(deg_centrality.get(n, 0.0)), 4),
                "betweenness": round(float(between_centrality.get(n, 0.0)), 4),
                "pagerank": round(float(pagerank.get(n, 0.0)), 4),
                "followers": G.nodes[n].get("followers", 0),
                "following": G.nodes[n].get("following", 0),
                "primary_topic": user_primary_topic.get(n, "General"),
                "x": round(float(coords[0]) * 100.0, 2), # Scale for 3D world space
                "y": round(float(coords[1]) * 100.0, 2),
                "z": round(float(coords[2]) * 100.0, 2)
            })

        edge_payloads = []
        for u, v, data in G.edges(data=True):
            edge_payloads.append({
                "source": u,
                "target": v,
                "weight": round(float(data.get("weight", 1.0)), 2),
                "type": data.get("rel_type", "follow")
            })

        duration_ms = round((time.time() - start_time) * 1000, 2)

        return {
            "nodes": node_payloads,
            "edges": edge_payloads,
            "communities": community_summaries,
            "modularity": round(modularity, 4),
            "density": round(density, 4),
            "num_nodes": num_nodes,
            "num_edges": num_edges,
            "duration_ms": duration_ms
        }

# Global singleton
community_engine = CommunityEngine()
