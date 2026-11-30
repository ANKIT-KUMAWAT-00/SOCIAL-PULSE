import time
import numpy as np
import pandas as pd
from typing import List, Dict, Any, Tuple, Optional
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.decomposition import PCA, TruncatedSVD
from sklearn.cluster import KMeans, DBSCAN
import hdbscan
import umap

from app.ml.preprocessor import preprocess_corpus
from app.ml.metrics import compute_clustering_metrics

# Distinct obsidian-contrast editorial palette for clusters
CLUSTER_COLORS = [
    "#56B4F9", # Electric Sky Blue
    "#FF2E93", # Cyber Magenta
    "#22D3EE", # Ice Cyan
    "#C084FC", # Luminous Orchid
    "#34D399", # Mint Pulse
    "#FBBF24", # Amber Gold
    "#FB7185", # Coral Rose
    "#60A5FA", # Cobalt Glow
    "#E879F9", # Fuchsia Spark
    "#94A3B8"  # Silver Mist
]
OUTLIER_COLOR = "#475569" # Muted Slate for outliers / noise

class TopicEngine:
    def __init__(self):
        self._st_model = None

    def _get_embedding_model(self):
        if self._st_model is None:
            try:
                from sentence_transformers import SentenceTransformer
                # Lightweight, fast, high quality 384-dim semantic embedding model
                self._st_model = SentenceTransformer("all-MiniLM-L6-v2")
            except Exception as e:
                print(f"[TopicEngine] Could not load SentenceTransformer: {e}. Will use TF-IDF + SVD fallback.")
                self._st_model = False
        return self._st_model

    def extract_features(
        self,
        raw_texts: List[str],
        cleaned_texts: List[str],
        extractor_type: str = "embeddings"
    ) -> np.ndarray:
        """
        Extracts semantic embeddings or TF-IDF feature representations.
        """
        if extractor_type == "embeddings":
            model = self._get_embedding_model()
            if model:
                try:
                    embeddings = model.encode(raw_texts, show_progress_bar=False, normalize_embeddings=True)
                    return np.array(embeddings, dtype=np.float32)
                except Exception as e:
                    print(f"[TopicEngine] SentenceTransformer encoding error: {e}. Falling back to TF-IDF.")
            
            # High-fidelity Fallback: TF-IDF with SVD dense projection
            vectorizer = TfidfVectorizer(max_features=2500, ngram_range=(1, 2), sublinear_tf=True)
            tfidf_mat = vectorizer.fit_transform(cleaned_texts)
            n_components = min(128, max(10, tfidf_mat.shape[1] - 1, tfidf_mat.shape[0] - 1))
            svd = TruncatedSVD(n_components=n_components, random_state=42)
            dense_feats = svd.fit_transform(tfidf_mat)
            # L2 normalize
            norms = np.linalg.norm(dense_feats, axis=1, keepdims=True)
            norms[norms == 0] = 1.0
            return dense_feats / norms

        else: # "tfidf"
            vectorizer = TfidfVectorizer(max_features=2500, ngram_range=(1, 2), sublinear_tf=True)
            tfidf_mat = vectorizer.fit_transform(cleaned_texts)
            n_comp = min(64, max(5, tfidf_mat.shape[1] - 1, tfidf_mat.shape[0] - 1))
            svd = TruncatedSVD(n_components=n_comp, random_state=42)
            return svd.fit_transform(tfidf_mat)

    def reduce_dimensions(
        self,
        features: np.ndarray,
        method: str = "umap",
        n_components: int = 3
    ) -> np.ndarray:
        """
        Reduces feature dimensions to 2D or 3D coordinates for visualization and density clustering.
        """
        n_samples = features.shape[0]
        if n_samples < 5:
            return np.zeros((n_samples, n_components), dtype=np.float32)

        if method == "umap":
            try:
                n_neighbors = min(15, max(3, n_samples - 1))
                reducer = umap.UMAP(
                    n_components=n_components,
                    n_neighbors=n_neighbors,
                    min_dist=0.15,
                    metric="cosine",
                    random_state=42
                )
                coords = reducer.fit_transform(features)
                return coords
            except Exception as e:
                print(f"[TopicEngine] UMAP error: {e}. Falling back to PCA.")
        
        # PCA fallback
        n_comp = min(n_components, features.shape[1], n_samples)
        pca = PCA(n_components=n_comp, random_state=42)
        coords = pca.fit_transform(features)
        if coords.shape[1] < n_components:
            pad = np.zeros((n_samples, n_components - coords.shape[1]))
            coords = np.hstack([coords, pad])
        return coords

    def cluster_data(
        self,
        features: np.ndarray,
        algorithm: str = "hdbscan",
        n_clusters: int = 5,
        min_cluster_size: int = 5,
        eps: float = 0.5,
        min_samples: int = 5
    ) -> np.ndarray:
        """
        Runs unsupervised clustering on extracted feature representations.
        Returns cluster label array (-1 for outliers, 0..K-1 for clusters).
        """
        n_samples = len(features)
        if n_samples < 2:
            return np.zeros(n_samples, dtype=int)

        if algorithm == "hdbscan":
            # Scale min_cluster_size: aim for 5-10% of dataset, floor at 5, ceil at 30
            min_c_size = max(5, min(30, max(min_cluster_size, n_samples // 20)))
            # Use leaf selection for fewer, larger clusters
            clusterer = hdbscan.HDBSCAN(
                min_cluster_size=min_c_size,
                min_samples=max(3, min_c_size // 3),
                metric="euclidean",
                cluster_selection_method="leaf",
                cluster_selection_epsilon=0.0,
                prediction_data=False
            )
            labels = clusterer.fit_predict(features)
            unique_valid = len(set(labels) - {-1})
            # If > 10 clusters or all outliers, fall back to K-Means with n_clusters=5
            if np.all(labels == -1) or unique_valid > 10:
                k = min(n_clusters, max(2, n_samples // 20))
                km = KMeans(n_clusters=k, random_state=42, n_init='auto')
                labels = km.fit_predict(features)
            return labels

        elif algorithm == "kmeans":
            k = min(n_clusters, max(2, n_samples // 3))
            km = KMeans(n_clusters=k, random_state=42, n_init='auto')
            return km.fit_predict(features)

        elif algorithm == "dbscan":
            db = DBSCAN(eps=eps, min_samples=min_samples, metric="cosine")
            labels = db.fit_predict(features)
            return labels

        else:
            raise ValueError(f"Unsupported clustering algorithm: {algorithm}")

    def extract_cluster_topics(
        self,
        cleaned_texts: List[str],
        raw_texts: List[str],
        labels: np.ndarray,
        features: np.ndarray
    ) -> List[Dict[str, Any]]:
        """
        Extracts representative c-TF-IDF keywords, human-readable labels, and exemplar posts per cluster.
        """
        unique_labels = sorted(list(set(labels)))
        cluster_info_list = []
        total_docs = len(cleaned_texts)

        # Build concatenated docs per cluster for class-based TF-IDF (c-TF-IDF)
        cluster_docs = {}
        for idx, lbl in enumerate(labels):
            cluster_docs.setdefault(lbl, []).append(cleaned_texts[idx])

        # Group docs into single virtual document per cluster
        grouped_labels = []
        grouped_texts = []
        for lbl, doc_list in cluster_docs.items():
            grouped_labels.append(lbl)
            grouped_texts.append(" ".join(doc_list))

        vectorizer = TfidfVectorizer(max_features=1000, ngram_range=(1, 2))
        try:
            c_tfidf_matrix = vectorizer.fit_transform(grouped_texts).toarray()
            vocab = np.array(vectorizer.get_feature_names_out())
        except Exception:
            c_tfidf_matrix = None
            vocab = []

        color_idx = 0
        for i, lbl in enumerate(grouped_labels):
            is_outlier = (lbl == -1)
            doc_indices = [idx for idx, l in enumerate(labels) if l == lbl]
            cluster_size = len(doc_indices)
            percentage = round((cluster_size / total_docs) * 100, 2)

            # Top Keywords via c-TF-IDF
            if not is_outlier and c_tfidf_matrix is not None and len(vocab) > 0:
                top_word_indices = c_tfidf_matrix[i].argsort()[::-1][:8]
                top_keywords = [str(vocab[w]) for w in top_word_indices if c_tfidf_matrix[i][w] > 0]
            else:
                top_keywords = ["unclassified", "general", "noise"] if is_outlier else ["topic"]

            # Formulate topic title
            if is_outlier:
                topic_name = "Noise & Outlier Posts"
                color = OUTLIER_COLOR
            else:
                color = CLUSTER_COLORS[color_idx % len(CLUSTER_COLORS)]
                color_idx += 1
                meaningful_words = [w.title() for w in top_keywords[:3]]
                topic_name = f"Topic #{lbl + 1}: " + " / ".join(meaningful_words)

            # Representative exemplar posts (closest to centroid)
            cluster_feats = features[doc_indices]
            centroid = np.mean(cluster_feats, axis=0)
            dists = np.linalg.norm(cluster_feats - centroid, axis=1)
            closest_indices = [doc_indices[k] for k in dists.argsort()[:3]]
            representative_posts = [raw_texts[k] for k in closest_indices]

            cluster_info_list.append({
                "cluster_label_id": int(lbl),
                "name": topic_name,
                "top_keywords": top_keywords,
                "representative_posts": representative_posts,
                "post_count": cluster_size,
                "percentage": percentage,
                "coherence_score": round(float(np.mean(1.0 / (1.0 + dists))), 3),
                "color": color,
                "is_outlier": is_outlier
            })

        return sorted(cluster_info_list, key=lambda x: (x["is_outlier"], -x["post_count"]))

    def run_full_pipeline(
        self,
        raw_texts: List[str],
        algorithm: str = "hdbscan",
        feature_extractor: str = "embeddings",
        n_clusters: int = 5,
        min_cluster_size: int = 5,
        eps: float = 0.5,
        min_samples: int = 5,
        dim_reduction: str = "umap"
    ) -> Dict[str, Any]:
        """
        Executes end-to-end Topic Discovery pipeline.
        Returns 2D/3D coordinates, cluster assignments, metadata, and evaluation metrics.
        """
        start_time = time.time()
        cleaned_texts = preprocess_corpus(raw_texts)

        # 1. Feature Extraction
        features = self.extract_features(raw_texts, cleaned_texts, extractor_type=feature_extractor)

        # 2. Clustering
        labels = self.cluster_data(
            features=features,
            algorithm=algorithm,
            n_clusters=n_clusters,
            min_cluster_size=min_cluster_size,
            eps=eps,
            min_samples=min_samples
        )

        # 3. Dimensionality Reduction (3D for 3D scatter and 2D for fallback/2D view)
        coords_3d = self.reduce_dimensions(features, method=dim_reduction, n_components=3)

        # 4. Metrics Computation
        metrics = compute_clustering_metrics(features, labels)

        # 5. Extract Cluster Interpretations & Keywords
        cluster_summaries = self.extract_cluster_topics(cleaned_texts, raw_texts, labels, features)

        duration_ms = round((time.time() - start_time) * 1000, 2)

        return {
            "labels": labels.tolist(),
            "coords_3d": coords_3d.tolist(),
            "cluster_summaries": cluster_summaries,
            "metrics": metrics,
            "duration_ms": duration_ms
        }

# Global singleton
topic_engine = TopicEngine()
