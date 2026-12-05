import React, { useEffect, useState } from "react";
import axios from "axios";

/**
 * Premium Google Business Profile Reviews display for the Le Charlot homepage.
 *
 * Fetches cached reviews from the backend (/api/reviews). The backend owns all
 * Google OAuth tokens and API calls, so this component never touches credentials.
 *
 * States:
 *   - loading   : initial fetch
 *   - disconnected : Google not authorized / not configured (shows connect CTA)
 *   - empty     : authorized but no reviews yet
 *   - success   : real reviewer cards with stars, names, text, dates
 *
 * Styling: luxury black-and-gold, consistent with the existing homepage.
 */

const GOOGLE_SEARCH_URL =
  "https://www.google.com/search?q=Le+Charlot+Limousine+reviews";

function formatRelativeDate(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return null;
  const now = new Date();
  const days = Math.floor((now - date) / (1000 * 60 * 60 * 24));
  if (days < 1) return "Today";
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months === 1) return "1 month ago";
  if (months < 12) return `${months} months ago`;
  return `${Math.floor(months / 12)} years ago`;
}

function initials(name) {
  if (!name) return "?";
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function StarRating({ rating, size = 20 }) {
  const full = Math.max(0, Math.min(5, Math.round(rating || 0)));
  return (
    <span className="flex items-center gap-1 text-[#D4AF37]" aria-label={`${full} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <span key={i} className={`text-${size}`}>
          {i < full ? "★" : "☆"}
        </span>
      ))}
    </span>
  );
}

function ReviewCard({ review }) {
  const hasPhoto = Boolean(review.authorProfilePhotoUrl);
  return (
    <article className="bg-[#1a1a1a] border border-[#D4AF37]/20 rounded-2xl p-6 hover:border-[#D4AF37]/60 transition-all duration-300">
      <div className="flex items-start gap-4 mb-4">
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${
            hasPhoto
              ? "bg-[#0B0B0B]"
              : "bg-[#222222] text-[#D4AF37] border border-[#D4AF37]/40"
          }`}
        >
          {hasPhoto ? (
            <img
              src={review.authorProfilePhotoUrl}
              alt={review.authorName}
              className="w-full h-full rounded-full object-cover"
            />
          ) : (
            initials(review.authorName)
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 mb-1">
            <span className="text-[#D4AF37] font-semibold truncate">
              {review.authorName || "Google User"}
            </span>
            <span className="text-xs text-[#6B6B6B]">· {formatRelativeDate(review.updateTime)}</span>
          </div>
          <StarRating rating={review.rating} size={18} />
        </div>
      </div>
      {review.text ? (
        <p className="text-[#CFC7B2] text-sm leading-relaxed mb-4">
          “{review.text}”
        </p>
      ) : null}
      <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-[#D4AF37]/70 font-semibold">
        <span>Google</span>
        <span>review</span>
      </div>
    </article>
  );
}

export default function GoogleReviews() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await axios.get("/api/reviews", { timeout: 20000 });
        if (!cancelled) setData(response.data);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Failed to load reviews");
          setData({ connected: false, reviews: [] });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ---------- Loading ----------
  if (loading) {
    return (
      <section
        className="testimonials lc-testimonials lg:px-[12%] px-[8%] py-[50px] lg:py-[90px] bg-[#0B0B0B]"
      >
        <div className="testimonials-content mb-12 text-center text-white">
          <p className="uppercase text-sm tracking-[0.3em] rolex-gold-text mb-3">
            Client feedback
          </p>
          <h2 id="client-reviews-title" className="text-3xl md:text-4xl font-medium">
            Reviews, shared with care
          </h2>
        </div>
        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-[#1a1a1a] border border-[#D4AF37]/20 rounded-2xl p-6 animate-pulse">
              <div className="h-4 bg-[#222222] rounded w-32 mb-4" />
              <div className="flex items-baseline gap-2 mb-1">
                <div className="h-5 bg-[#222222] rounded w-24" />
                <div className="h-5 bg-[#222222] rounded w-12" />
              </div>
              <div className="flex items-center gap-2 text-[#D4AF37]/70 text-[10px] uppercase tracking-wider font-semibold mb-4">
                <span className="h-4 bg-[#222222] rounded w-10" />
                <span className="h-4 bg-[#222222] rounded w-16" />
              </div>
              <div className="h-4 bg-[#222222] rounded w-full/3 mb-2" />
              <div className="h-4 bg-[#222222] rounded w-full/2" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  // ---------- Error / Disconnected ----------
  if (!data || !data.connected) {
    return (
      <section
        className="testimonials lc-testimonials lg:px-[12%] px-[8%] py-[50px] lg:py-[90px] bg-[#0B0B0B]"
      >
        <div className="testimonials-content mb-12 text-center text-white">
          <p className="uppercase text-sm tracking-[0.3em] rolex-gold-text mb-3">
            Client feedback
          </p>
          <h2 id="client-reviews-title" className="text-3xl md:text-4xl font-medium">
            Reviews, shared with care
          </h2>
          {/* <p className="text-[#CFC7B2] mt-4 max-w-xl mx-auto text-sm leading-relaxed">
            {data?.message ||
              "Google Business Profile reviews are not connected yet. Verified customer feedback will appear here once the integration is authorized."}
          </p> */}
        </div>

        <div className="max-w-2xl mx-auto grid gap-6 items-center text-center md:text-left">
          <div className="bg-[#1a1a1a] border border-[#D4AF37]/20 rounded-2xl p-8">
            <p className="text-[#CFC7B2] mb-6 text-sm leading-relaxed">
              Connect Le Charlot Limousine’s Google Business Profile to display
              genuine, verified guest reviews directly on the homepage.
            </p>
            <button
              onClick={() => {
                window.location.href = "/api/reviews/authorize";
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#D4AF37] text-black px-8 py-3 text-sm font-semibold uppercase tracking-wider hover:bg-white transition-all duration-300"
            >
              Connect Google Business Profile
            </button>
          </div>

          <div className="bg-[#1a1a1a] border border-[#D4AF37]/20 rounded-2xl p-6">
            <p className="text-[#CFC7B2] mb-4 text-sm leading-relaxed">
              In the meantime, get in touch with our team directly:
            </p>
            <button
              onClick={() => {
                window.location.href = "/contact";
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#D4AF37]/40 text-[#D4AF37] px-8 py-3 text-sm font-semibold uppercase tracking-wider hover:bg-[#D4AF37]/10 transition-all duration-300"
            >
              Contact our team →
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ---------- Empty (authorized, no reviews) ----------
  if (!data.reviews || data.reviews.length === 0) {
    return (
      <section
        className="testimonials lc-testimonials lg:px-[12%] px-[8%] py-[50px] lg:py-[90px] bg-[#0B0B0B]"
      >
        <div className="testimonials-content mb-12 text-center text-white">
          <p className="uppercase text-sm tracking-[0.3em] rolex-gold-text mb-3">
            Client feedback
          </p>
          <h2 id="client-reviews-title" className="text-3xl md:text-4xl font-medium">
            Reviews, shared with care
          </h2>
          <p className="text-[#CFC7B2] mt-4 max-w-xl mx-auto text-sm">
            No verified Google reviews have been collected yet. Be the first to
            share your experience.
          </p>
        </div>
        <div className="max-w-2xl mx-auto text-center">
          <a
            href={GOOGLE_SEARCH_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#D4AF37] text-black px-8 py-3 text-sm font-semibold uppercase tracking-wider hover:bg-white transition-all duration-300"
          >
            Write a review on Google
          </a>
        </div>
      </section>
    );
  }

  // ---------- Success ----------
  return (
    <section
      className="testimonials lc-testimonials lg:px-[12%] px-[8%] py-[50px] lg:py-[90px] bg-[#0B0B0B]"
      aria-labelledby="client-reviews-title"
    >
      <div className="testimonials-content mb-12 text-center text-white">
        <p className="uppercase text-sm tracking-[0.3em] rolex-gold-text mb-3">
          Client feedback
        </p>
        <h2 id="client-reviews-title" className="text-3xl md:text-4xl font-medium">
          Reviews, shared with care
        </h2>
        <div className="mt-6 flex items-center justify-center gap-2">
          <StarRating rating={data.averageRating} size={22} />
          <span className="text-[#D4AF37] font-semibold">
            {data.averageRating?.toFixed(1)}
          </span>
          <span className="text-[#CFC7B2]/80 text-sm">
            · {data.totalReviewCount} Google reviews
          </span>
        </div>
        {data.warning && (
          <p className="mt-4 text-xs text-[#D4AF37]/60 uppercase tracking-wider">
            Showing cached reviews; live refresh temporarily unavailable.
          </p>
        )}
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
        {data.reviews.map((review) => (
          <ReviewCard key={review.id} review={review} />
        ))}
      </div>

      <div className="mt-12 text-center space-y-3">
        <a
          href={GOOGLE_SEARCH_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 text-[#D4AF37] hover:underline font-medium text-sm"
        >
          View all reviews on Google →
        </a>
        <a
          href={GOOGLE_SEARCH_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 text-[#D4AF37] hover:underline font-medium text-sm"
        >
          Write a review on Google →
        </a>
      </div>

      <p className="mt-10 text-[10px] text-[#6B6B6B] uppercase tracking-wider text-center">
        Genuine guest reviews sourced from Le Charlot Limousine’s Google Business
        Profile. Reviews are cached and refreshed periodically.
      </p>
    </section>
  );
}
