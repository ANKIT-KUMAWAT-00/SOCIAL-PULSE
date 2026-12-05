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


class PostDetailResponse(BaseModel):
    post_id: str
    dataset_id: int
    author: str
    text: str
    timestamp: Optional[str] = None
    likes: int = 0
    comments: int = 0
    shares: int = 0
    topic_cluster_id: Optional[int] = None
    topic_name: str = "General"
    topic_color: str = "#4FA3E0"
    topic_keywords: List[str] = []
    community_name: str = "Unassigned"
    community_color: str = "#4DB6A0"
    author_pagerank: float = 0.0
    author_followers: int = 0
    item_type: str = "post"
    story_title: Optional[str] = None
    description: Optional[str] = None
    source_url: Optional[str] = None
    discussion_url: Optional[str] = None
    article_author: Optional[str] = None
    article_published: Optional[str] = None
    source_domain: Optional[str] = None
    hero_image: Optional[str] = None
    reading_time_min: int = 0
    article_blocks: List[Dict[str, Any]] = []
    replies: List[Dict[str, Any]] = []
    related_posts: List[Dict[str, Any]] = []


class CommunityRayItem(BaseModel):
    community_id: int
    name: str
    color: str
    member_count: int
    internal_density: float = 0.0
    post_count: int = 0
    engagement_score: int = 0
    growth_rate: float = 0.0
    momentum_status: str = "STEADY"
    top_topic_id: Optional[int] = None
    top_topic_name: str = "General"
    top_actor: Optional[Dict[str, Any]] = None
    temporal_volume: List[Dict[str, Any]] = []
    top_posts: List[Dict[str, Any]] = []


class CommunityRaysResponse(BaseModel):
    dataset_id: int
    total_posts: int = 0
    total_users: int = 0
    total_communities: int = 0
    rising_count: int = 0
    cooling_count: int = 0
    rays: List[CommunityRayItem] = []
