from typing import List, Dict, Any, Optional
from pydantic import BaseModel

class OverviewMetricsResponse(BaseModel):
    dataset_id: Optional[int]
    dataset_name: Optional[str]
    is_synthetic: bool
    total_posts: int
    total_users: int
    total_connections: int
    discovered_topics: int
    discovered_communities: int
    noise_outlier_percentage: float
    modularity_score: float
    avg_clustering_coefficient: float
    topic_distribution: List[Dict[str, Any]]
    community_distribution: List[Dict[str, Any]]
    recent_activity: List[Dict[str, Any]]
    algorithm_benchmark: List[Dict[str, Any]]

class TrendingTopicItem(BaseModel):
    topic_id: int
    topic_name: str
    color: str
    post_count: int
    growth_rate: float
    top_keywords: List[str]
    temporal_volume: List[Dict[str, Any]] # e.g. [{"date": "Nov 01", "count": 12}, ...]
    # Detailed trend analytics
    momentum_status: str = "STEADY"
    trending_score: float = 0.0
    early_window_count: int = 0
    recent_window_count: int = 0
    early_window_label: str = ""
    recent_window_label: str = ""
    total_likes: int = 0
    total_comments: int = 0
    total_shares: int = 0
    engagement_score: int = 0
    avg_engagement: float = 0.0
    unique_authors: int = 0
    peak_date: str = ""
    peak_count: int = 0
    top_communities: List[Dict[str, Any]] = []
    top_posts: List[Dict[str, Any]] = []

class TrendingTopicsResponse(BaseModel):
    dataset_id: int
    trending_topics: List[TrendingTopicItem]

class TopicCommunityMatrixResponse(BaseModel):
    dataset_id: int
    topics: List[Dict[str, Any]] # [{id, name, color}]
    communities: List[Dict[str, Any]] # [{id, name, color, member_count}]
    matrix: List[List[float]] # communities x topics normalized affinity matrix
    insights: List[str] # Key automatically inferred cross-sectional insights
