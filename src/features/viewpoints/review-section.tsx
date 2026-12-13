"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ViewpointReview = {
  viewpoint_id: string;
  user_id: string;
  rating: number;
  comment: string;
  author_name: string;
  created_at: string;
  updated_at: string;
};

const REVIEW_SELECT =
  "viewpoint_id,user_id,rating,comment,author_name,created_at,updated_at";
const COMMENT_MAX_LENGTH = 1000;

export function ReviewSection({ viewpointId }: { viewpointId: string }) {
  const auth = useAuthSession();
  const [reviews, setReviews] = useState<ViewpointReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [draftEdited, setDraftEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const ownReview =
    auth.status === "signed-in"
      ? reviews.find((review) => review.user_id === auth.user.id)
      : undefined;
  const formRating = draftEdited ? rating : (ownReview?.rating ?? rating);
  const formComment = draftEdited ? comment : (ownReview?.comment ?? comment);
  const averageRating = useMemo(
    () =>
      reviews.length
        ? reviews.reduce((sum, review) => sum + review.rating, 0) /
          reviews.length
        : 0,
    [reviews],
  );

  useEffect(() => {
    let active = true;
    createSupabaseBrowserClient()
      .from("viewpoint_reviews")
      .select(REVIEW_SELECT)
      .eq("viewpoint_id", viewpointId)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setLoadError("Could not load reviews for this viewpoint.");
        else setReviews((data ?? []) as ViewpointReview[]);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewpointId]);

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (auth.status !== "signed-in" || submitting) return;
    const trimmedComment = formComment.trim();
    if (!Number.isInteger(formRating) || formRating < 1 || formRating > 5) {
      setFormError("Choose a rating from 1 to 5 stars.");
      return;
    }
    if (!trimmedComment || trimmedComment.length > COMMENT_MAX_LENGTH) {
      setFormError("Write a comment between 1 and 1,000 characters.");
      return;
    }

    setSubmitting(true);
    setFormError("");
    setNotice("");
    const metadataName = auth.user.user_metadata?.display_name;
    const authorName =
      typeof metadataName === "string" && metadataName.trim()
        ? metadataName.trim().slice(0, 100)
        : "ViewFinder member";
    const { data, error } = await createSupabaseBrowserClient()
      .from("viewpoint_reviews")
      .upsert(
        {
          viewpoint_id: viewpointId,
          user_id: auth.user.id,
          rating: formRating,
          comment: trimmedComment,
          author_name: authorName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "viewpoint_id,user_id" },
      )
      .select(REVIEW_SELECT)
      .single();

    if (error) {
      setFormError("Your review could not be saved. Please try again.");
    } else {
      const savedReview = data as ViewpointReview;
      setReviews((current) => {
        const next = current.filter(
          (review) => review.user_id !== savedReview.user_id,
        );
        return [savedReview, ...next].sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        );
      });
      setComment(savedReview.comment);
      setRating(savedReview.rating);
      setDraftEdited(false);
      setNotice(
        ownReview
          ? "Your review has been updated."
          : "Your review has been posted.",
      );
    }
    setSubmitting(false);
  }

  return (
    <section className="review-section" aria-labelledby="reviews-heading">
      <div className="review-heading-row">
        <div>
          <p className="eyebrow">Community notes</p>
          <h2 id="reviews-heading">Reviews</h2>
        </div>
        {reviews.length > 0 && (
          <div
            className="review-summary"
            aria-label={`${averageRating.toFixed(1)} out of 5 stars, ${reviews.length} reviews`}
          >
            <Star size={18} fill="currentColor" aria-hidden="true" />
            <strong>{averageRating.toFixed(1)}</strong>
            <span>({reviews.length})</span>
          </div>
        )}
      </div>

      {auth.status === "signed-in" ? (
        <form className="review-form" onSubmit={submitReview}>
          <h3>{ownReview ? "Edit your review" : "Share your experience"}</h3>
          <fieldset className="review-rating" disabled={submitting}>
            <legend>Your rating</legend>
            <div
              className="review-stars"
              role="group"
              aria-label="Choose a rating"
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                  aria-pressed={formRating === value}
                  className={
                    value <= formRating ? "review-star selected" : "review-star"
                  }
                  key={value}
                  onClick={() => {
                    setDraftEdited(true);
                    setRating(value);
                  }}
                  type="button"
                >
                  <Star
                    size={23}
                    fill={value <= formRating ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </fieldset>
          <label
            className="review-comment-label"
            htmlFor={`review-comment-${viewpointId}`}
          >
            Your comment
          </label>
          <textarea
            id={`review-comment-${viewpointId}`}
            className="review-comment"
            value={formComment}
            onChange={(event) => {
              setDraftEdited(true);
              setComment(event.target.value);
            }}
            maxLength={COMMENT_MAX_LENGTH}
            rows={4}
            placeholder="What should other visitors know?"
            required
          />
          <div className="review-form-footer">
            <span>
              {formComment.length}/{COMMENT_MAX_LENGTH}
            </span>
            <button
              className="review-submit"
              type="submit"
              disabled={submitting}
            >
              {submitting
                ? "Saving…"
                : ownReview
                  ? "Update review"
                  : "Post review"}
            </button>
          </div>
          {formError && (
            <p className="review-error" role="alert">
              {formError}
            </p>
          )}
          {notice && (
            <p className="review-notice" role="status">
              {notice}
            </p>
          )}
        </form>
      ) : auth.status === "signed-out" ? (
        <p className="review-sign-in">
          <Link
            href={`/login?next=${encodeURIComponent(`/viewpoints/${viewpointId}`)}`}
          >
            Sign in
          </Link>{" "}
          to write a review.
        </p>
      ) : null}

      <div className="review-list" aria-live="polite">
        {loading ? (
          <p className="review-muted">Loading reviews…</p>
        ) : loadError ? (
          <p className="review-error" role="alert">
            {loadError}
          </p>
        ) : reviews.length === 0 ? (
          <p className="review-muted">
            No reviews yet. Be the first to share your experience.
          </p>
        ) : (
          reviews.map((review) => (
            <article className="review-card" key={review.user_id}>
              <div className="review-card-top">
                <strong>{review.author_name}</strong>
                <time dateTime={review.updated_at}>
                  {new Date(review.updated_at).toLocaleDateString()}
                </time>
              </div>
              <div
                className="review-card-stars"
                aria-label={`${review.rating} out of 5 stars`}
              >
                {Array.from({ length: 5 }, (_, index) => (
                  <Star
                    key={index}
                    size={14}
                    fill={index < review.rating ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p>{review.comment}</p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
