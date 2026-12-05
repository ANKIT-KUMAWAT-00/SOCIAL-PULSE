import re
import string
from typing import List

# Standard English stopwords set without external NLTK download overhead
STOPWORDS = {
    "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "aren't",
    "as", "at", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by",
    "can't", "cannot", "could", "couldn't", "did", "didn't", "do", "does", "doesn't", "doing", "don't",
    "down", "during", "each", "few", "for", "from", "further", "had", "hadn't", "has", "hasn't", "have",
    "haven't", "having", "he", "he'd", "he'll", "he's", "her", "here", "here's", "hers", "herself",
    "him", "himself", "his", "how", "how's", "i", "i'd", "i'll", "i'm", "i've", "if", "in", "into",
    "is", "isn't", "it", "it's", "its", "itself", "let's", "me", "more", "most", "mustn't", "my",
    "myself", "no", "nor", "not", "of", "off", "on", "once", "only", "or", "other", "ought", "our",
    "ours", "ourselves", "out", "over", "own", "same", "shan't", "she", "she'd", "she'll", "she's",
    "should", "shouldn't", "so", "some", "such", "than", "that", "that's", "the", "their", "theirs",
    "them", "themselves", "then", "there", "there's", "these", "they", "they'd", "they'll", "they're",
    "they've", "this", "those", "through", "to", "too", "under", "until", "up", "very", "was", "wasn't",
    "we", "we'd", "we'll", "we're", "we've", "were", "weren't", "what", "what's", "when", "when's",
    "where", "where's", "which", "while", "who", "who's", "whom", "why", "why's", "with", "won't",
    "would", "wouldn't", "you", "you'd", "you'll", "you're", "you've", "your", "yours", "yourself",
    "yourselves", "just", "like", "get", "got", "also", "one", "new", "team", "using",
    "can", "right", "time", "much", "really", "people", "seems", "thats", "think",
    "know", "make", "made", "good", "well", "still", "even", "going", "way", "want",
    "need", "actually", "something", "thing", "things", "lot", "many", "use", "used",
    "work", "working", "look", "see", "say", "said", "will", "dont", "didnt", "cant",
    "isnt", "arent", "wont", "youre", "theyre", "ive", "heres", "two", "first",
    "great", "better", "pretty", "probably", "maybe", "sure", "around", "might",
    "every", "point", "case", "year", "years", "day", "days", "pretty", "much",
    "already", "always", "never", "since", "though", "enough", "without", "another",
    "back", "take", "keep", "find", "give", "come", "feel", "mean", "tried", "trying"
}

def clean_social_text(text: str) -> str:
    """
    Cleans raw social media text:
    - Removes URLs and HTML tags
    - Handles handles and hashtags gracefully (strips @ and # while keeping token)
    - Removes non-alphanumeric punctuation while preserving technical tokens
    - Normalizes multiple whitespace
    """
    if not text:
        return ""

    # Remove URLs
    text = re.sub(r'https?://\S+|www\.\S+', '', text)
    # Remove HTML tags
    text = re.sub(r'<.*?>', '', text)
    # Strip @ from mentions and # from hashtags
    text = re.sub(r'[@#](\w+)', r'\1', text)
    # Convert to lowercase
    text = text.lower()
    # Replace dashes and underscores with spaces
    text = re.sub(r'[-_]', ' ', text)
    # Remove remaining punctuation
    text = text.translate(str.maketrans('', '', string.punctuation))
    # Remove extra spaces
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def tokenize_and_remove_stopwords(cleaned_text: str) -> List[str]:
    """
    Tokenizes text and filters out common stopwords and single-character tokens.
    """
    tokens = cleaned_text.split()
    return [t for t in tokens if len(t) > 2 and t not in STOPWORDS]

def preprocess_corpus(texts: List[str]) -> List[str]:
    """
    Full pipeline on a collection of social media texts.
    Returns cleaned, normalized, space-joined token strings.
    """
    processed = []
    for t in texts:
        cleaned = clean_social_text(t)
        tokens = tokenize_and_remove_stopwords(cleaned)
        processed.append(" ".join(tokens) if tokens else cleaned)
    return processed
