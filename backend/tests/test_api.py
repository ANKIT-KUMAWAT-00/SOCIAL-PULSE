import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health_check():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"

def test_root_team_info():
    res = client.get("/")
    assert res.status_code == 200
    data = res.json()
    assert data["app"] == "SocialPulse Intelligence Platform"
    team_names = [m["name"] for m in data["team"]]
    assert "Ankit Kumawat" in team_names
    assert "Konala Venkata Sri Sai Surya" in team_names
    assert "Bhavya Nasa" in team_names

def test_datasets_and_pipeline():
    # 1. Fetch datasets (should contain seeded initial benchmark)
    res = client.get("/api/datasets")
    assert res.status_code == 200
    datasets = res.json()
    assert len(datasets) > 0
    ds_id = datasets[0]["id"]

    # 2. Analytics Overview
    ov_res = client.get(f"/api/analytics/overview?dataset_id={ds_id}")
    assert ov_res.status_code == 200
    ov_data = ov_res.json()
    assert ov_data["total_posts"] > 0
    assert ov_data["total_users"] > 0
    assert ov_data["discovered_topics"] > 0
    assert ov_data["discovered_communities"] > 0
    assert "topic_distribution" in ov_data
    assert "community_distribution" in ov_data

    # 3. Topic Visualization
    t_res = client.get(f"/api/topics/visualization?dataset_id={ds_id}")
    assert t_res.status_code == 200
    t_data = t_res.json()
    assert len(t_data["clusters"]) > 0
    assert len(t_data["points"]) > 0
    # verify 3D coordinates exist on scatter points
    sample_pt = t_data["points"][0]
    assert "x" in sample_pt and "y" in sample_pt and "z" in sample_pt

    # 4. Community Network Graph
    c_res = client.get(f"/api/communities/network?dataset_id={ds_id}")
    assert c_res.status_code == 200
    c_data = c_res.json()
    assert len(c_data["nodes"]) > 0
    assert len(c_data["edges"]) > 0
    sample_node = c_data["nodes"][0]
    assert "pagerank" in sample_node
    assert "degree" in sample_node
    assert "betweenness" in sample_node
    assert "x" in sample_node and "y" in sample_node and "z" in sample_node

    # 5. Trending Topics
    tr_res = client.get(f"/api/analytics/trending?dataset_id={ds_id}")
    assert tr_res.status_code == 200
    tr_data = tr_res.json()
    assert len(tr_data["trending_topics"]) > 0

    # 6. Topic-Community Matrix
    m_res = client.get(f"/api/analytics/topic-community-matrix?dataset_id={ds_id}")
    assert m_res.status_code == 200
    m_data = m_res.json()
    assert len(m_data["topics"]) > 0
    assert len(m_data["communities"]) > 0
    assert len(m_data["matrix"]) > 0
    assert len(m_data["insights"]) > 0

def test_ml_experiment_run():
    datasets = client.get("/api/datasets").json()
    ds_id = datasets[0]["id"]

    # Run K-Means experiment
    exp_res = client.post("/api/experiments/run", json={
        "dataset_id": ds_id,
        "name": "K-Means k=4 Benchmark",
        "algorithm_type": "kmeans",
        "pipeline_type": "topic",
        "parameters": {
            "n_clusters": 4,
            "feature_extractor": "embeddings"
        }
    })
    assert exp_res.status_code == 200
    exp_data = exp_res.json()
    assert exp_data["num_clusters"] == 4
    assert exp_data["silhouette_score"] is not None
    assert exp_data["execution_time_ms"] > 0

def test_synthetic_lifecycle_and_reclustering():
    # Create synthetic dataset
    create_res = client.post("/api/datasets/synthetic", json={
        "name": "Temp Test Cohort",
        "description": "Automated lifecycle verification dataset",
        "num_posts": 60,
        "num_users": 20,
        "outlier_ratio": 0.1
    })
    assert create_res.status_code == 200
    ds = create_res.json()
    temp_id = ds["id"]
    assert ds["is_synthetic"] is True
    assert ds["num_posts"] == 60
    assert ds["num_users"] == 20

    # Re-run topic clustering with K-Means + PCA
    topic_res = client.post("/api/topics/run", json={
        "dataset_id": temp_id,
        "algorithm": "kmeans",
        "n_clusters": 4,
        "dim_reduction": "pca",
        "feature_extractor": "tfidf"
    })
    assert topic_res.status_code == 200
    t_json = topic_res.json()
    assert t_json["num_clusters"] == 4
    assert t_json["total_points"] == 60

    # Re-run Louvain community detection
    comm_res = client.post("/api/communities/run", json={
        "dataset_id": temp_id,
        "resolution": 1.2
    })
    assert comm_res.status_code == 200
    c_json = comm_res.json()
    assert c_json["num_nodes"] == 20
    assert len(c_json["communities"]) >= 1

    # Delete temporary dataset cleanly
    del_res = client.delete(f"/api/datasets/{temp_id}")
    assert del_res.status_code == 200

def test_error_handling():
    assert client.get("/api/datasets/999999").status_code == 404
    assert client.get("/api/topics/999999").status_code == 404
    assert client.get("/api/communities/999999").status_code == 404


def test_communities_have_non_empty_top_discussed_topics():
    """Phase 0 item 3: communities must have top_discussed_topics populated after full pipeline."""
    res = client.get("/api/datasets")
    assert res.status_code == 200
    datasets = res.json()
    assert len(datasets) > 0
    ds_id = datasets[0]["id"]

    comms_res = client.get(f"/api/communities?dataset_id={ds_id}")
    assert comms_res.status_code == 200
    communities = comms_res.json()
    assert len(communities) > 0

    # At least one community must have non-empty top_discussed_topics
    communities_with_topics = [c for c in communities if c.get("top_discussed_topics")]
    assert len(communities_with_topics) > 0, (
        f"All communities have empty top_discussed_topics. "
        f"Sample: {communities[0]}"
    )


def test_network_nodes_have_non_general_primary_topic():
    """Phase 0 item 4: network nodes should have primary_topic resolved from post topic assignments."""
    res = client.get("/api/datasets")
    assert res.status_code == 200
    datasets = res.json()
    ds_id = datasets[0]["id"]

    net_res = client.get(f"/api/communities/network?dataset_id={ds_id}")
    assert net_res.status_code == 200
    net_data = net_res.json()
    assert len(net_data["nodes"]) > 0

    # At least some nodes should have a topic other than "General"
    nodes_with_topic = [n for n in net_data["nodes"] if n.get("primary_topic", "General") != "General"]
    assert len(nodes_with_topic) > 0, (
        f"All nodes have primary_topic='General'. Expected resolved topic names."
    )


def test_trending_topics_detailed_metrics():
    """Verify /api/analytics/trending returns chronological timelines and detailed breakdown fields."""
    res = client.get("/api/analytics/trending")
    assert res.status_code == 200
    data = res.json()
    topics = data["trending_topics"]
    assert len(topics) > 0
    first = topics[0]
    assert first["momentum_status"] in {"SURGING", "RISING", "STEADY", "COOLING"}
    assert "early_window_count" in first and "recent_window_count" in first
    assert first["engagement_score"] >= 0
    assert len(first["top_posts"]) > 0
    assert len(first["top_communities"]) > 0


def test_post_detail_endpoint():
    """Verify /api/analytics/post-detail returns full post context, topic, community, and related posts."""
    ov_res = client.get("/api/analytics/overview?dataset_id=1")
    assert ov_res.status_code == 200
    recent = ov_res.json()["recent_activity"]
    assert len(recent) > 0
    sample_pid = recent[0]["post_id"]

    detail_res = client.get(f"/api/analytics/post-detail?post_id={sample_pid}&dataset_id=1")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["post_id"] == sample_pid
    assert len(detail["text"]) > 0
    assert "topic_name" in detail
    assert "community_name" in detail
    assert isinstance(detail.get("article_blocks"), list)
    assert isinstance(detail.get("reading_time_min"), int)

    assert client.get("/api/analytics/post-detail?post_id=nonexistent_999&dataset_id=1").status_code == 404


def test_article_reader_extracts_blocks():
    """Verify parse_html_article extracts editorial headings, linked paragraphs, images, quotes, and code."""
    from app.utils.article_reader import parse_html_article

    sample_html = """
    <html>
      <head>
        <meta name="author" content="Jane Doe" />
        <meta property="og:description" content="Lead research summary here." />
      </head>
      <body>
        <nav><a href="/home">Ignore nav link</a></nav>
        <article>
          <h1>Deep Discovery in Code</h1>
          <p>Since launching in September, we saw <a href="/updates">major progress</a> across distributed systems.</p>
          <figure>
            <img src="/assets/screenshot.png" alt="Terminal benchmark" />
            <figcaption>Figure 1: Live benchmark trace</figcaption>
          </figure>
          <blockquote>An unexpected finding emerged during nightly verification.</blockquote>
          <pre>patch: A8333726 -> EA8F1198</pre>
        </article>
      </body>
    </html>
    """
    parsed = parse_html_article(sample_html, base_url="https://example.org/posts/discovery")
    assert parsed["article_author"] == "Jane Doe"
    assert parsed["source_domain"] == "example.org"
    types = [b["type"] for b in parsed["blocks"]]
    assert types == ["heading", "paragraph", "image", "quote", "code"]
    para = parsed["blocks"][1]
    assert any(seg.get("href") == "https://example.org/updates" for seg in para["segments"])
    assert parsed["blocks"][2]["src"] == "https://example.org/assets/screenshot.png"
    assert parsed["blocks"][2]["caption"] == "Figure 1: Live benchmark trace"


def test_live_sync_status_and_incremental_upsert():
    """Verify /api/datasets/live-status and upsert_live_hn_batch deduplication & score updates."""
    from datetime import datetime
    from app.database import SessionLocal
    from app.models.dataset import Dataset
    from app.utils.live_sync import upsert_live_hn_batch

    status_res = client.get("/api/datasets/live-status")
    assert status_res.status_code == 200
    status_json = status_res.json()
    assert "version" in status_json and "interval_seconds" in status_json

    db = SessionLocal()
    temp_ds = Dataset(name="Temp Live Sync Test", description="test", is_synthetic=False)
    db.add(temp_ds)
    db.commit()
    db.refresh(temp_ds)
    temp_id = temp_ds.id
    db.close()

    try:
        sample_users = [
            {"user_id_str": f"u_{i}", "username": f"u_{i}", "follower_count": 10 + i, "following_count": 2}
            for i in range(12)
        ]
        sample_posts = [
            {
                "post_id_str": f"hn_test_{i}",
                "user_id_str": f"u_{i}",
                "text": f"Distributed systems kernel benchmark release number {i} for latency",
                "timestamp": datetime.utcnow(),
                "likes": 20 + i,
                "comments": 5,
                "shares": 1,
            }
            for i in range(12)
        ]
        sample_rels = [
            {"source_user_id_str": f"u_{i}", "target_user_id_str": f"u_{(i + 1) % 12}", "interaction_weight": 1.5}
            for i in range(12)
        ]

        ds_id, added, updated, _ = upsert_live_hn_batch(
            {"users": sample_users, "posts": sample_posts, "relationships": sample_rels},
            target_dataset_id=temp_id,
        )
        assert ds_id == temp_id
        assert added == 12
        assert updated == 0

        # Second pass updates likes on existing posts without duplicating rows
        sample_posts[0]["likes"] = 99
        _, added2, updated2, _ = upsert_live_hn_batch(
            {"users": sample_users, "posts": sample_posts, "relationships": sample_rels},
            target_dataset_id=temp_id,
        )
        assert added2 == 0
        assert updated2 == 1
    finally:
        assert client.delete(f"/api/datasets/{temp_id}").status_code == 200


def test_community_rays_endpoint():
    """Verify /api/analytics/community-rays returns real per-community telemetry streams."""
    res = client.get("/api/analytics/community-rays")
    assert res.status_code == 200
    data = res.json()
    assert data["total_communities"] > 0
    assert len(data["rays"]) == data["total_communities"]
    first = data["rays"][0]
    assert first["name"] and not first["name"].startswith("Community #")
    assert isinstance(first["temporal_volume"], list)
    assert "growth_rate" in first and "top_topic_name" in first
