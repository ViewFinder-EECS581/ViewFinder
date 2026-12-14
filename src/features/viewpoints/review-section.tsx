/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/viewpoints/review-section.tsx
 * Description: Renders the reviews block for one viewpoint: signed-in users can post or edit a 1-5 star review with a comment, and everyone sees the list with an average rating.
 * Inputs: viewpointId prop (string); auth session from useAuthSession; review rows loaded from the Supabase table viewpoint_reviews.
 * Outputs: Renders the reviews heading, average badge, review form or sign-in link, and review cards; upserts the user's review into viewpoint_reviews and updates local state.
 * Author: Lily Tran
 * Collaborators: Aiman Boullaouz
 * Other sources: Claude Code (AI assistant), Next.js documentation, React documentation, Supabase documentation, Lucide icons documentation
 * Creation date: 2026-12-12
 */

// Directive: makes this a client component because it uses hooks and the browser Supabase client
"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { useAuthSession } from "@/lib/auth-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

// Block: shape of one viewpoint_reviews row, as returned by the REVIEW_SELECT query below
type ViewpointReview = {
  viewpoint_id: string;
  user_id: string;
  rating: number;
  comment: string;
  author_name: string;
  created_at: string;
  updated_at: string;
};

// Block: column list for every viewpoint_reviews select, so each returned row matches ViewpointReview
const REVIEW_SELECT =
  "viewpoint_id,user_id,rating,comment,author_name,created_at,updated_at";
// Block: maximum review comment length, enforced by the textarea and checked again on submit
const COMMENT_MAX_LENGTH = 1000;

// Block: one review section for a viewpoint: average badge, review form for signed-in users, list
export function ReviewSection({ viewpointId }: { viewpointId: string }) {
  // Auth state (loading, signed-in, signed-out) from the shared session hook
  const auth = useAuthSession();
  // All reviews loaded for this viewpoint, newest first, shown in the list
  const [reviews, setReviews] = useState<ViewpointReview[]>([]);
  // True until the first load finishes, so the list shows a loading message instead of empty state
  const [loading, setLoading] = useState(true);
  // Load failure message, shown in place of the list when the fetch fails
  const [loadError, setLoadError] = useState("");
  // Star rating in the form, defaults to 5 stars for a brand-new review
  const [rating, setRating] = useState(5);
  // Comment text in the form, prefilled from the user's saved review when there is one
  const [comment, setComment] = useState("");
  // Set once the user edits the form, so a saved review stops overwriting the draft text
  const [draftEdited, setDraftEdited] = useState(false);
  // True while an upsert is in flight, disables the form to block double submits
  const [submitting, setSubmitting] = useState(false);
  // Validation or save error shown under the form
  const [formError, setFormError] = useState("");
  // Success message shown after a review is posted or updated
  const [notice, setNotice] = useState("");
  // Block: finds the signed-in user's own review, used to choose between posting and updating
  const ownReview =
    // Only a signed-in user can own a review; signed-out visitors get no own review
    auth.status === "signed-in"
      // Find the review written by the current user, if they have already reviewed this viewpoint
      ? reviews.find((review) => review.user_id === auth.user.id)
      : undefined;
  // Use the edited rating if the user touched the form, else prefill with the saved rating
  const formRating = draftEdited ? rating : (ownReview?.rating ?? rating);
  // Same rule for the comment: keep the user's draft, otherwise prefill from the saved comment
  const formComment = draftEdited ? comment : (ownReview?.comment ?? comment);
  // Block: average star rating over all reviews, shown in the badge
  const averageRating = useMemo(
    () =>
      // Guard against an empty list so the average is 0 instead of dividing by zero
      reviews.length
        ? reviews.reduce((sum, review) => sum + review.rating, 0) /
          reviews.length
        : 0,
    // Recalculate the average only when the review list changes
    [reviews],
  );

  // Block: effect that loads all reviews for this viewpoint on mount and whenever the id changes
  useEffect(() => {
    // Flag cleared on cleanup, so a slow response for an old viewpoint cannot overwrite newer state
    let active = true;
    // Browser Supabase client used to read the viewpoint_reviews table
    createSupabaseBrowserClient()
      .from("viewpoint_reviews")
      .select(REVIEW_SELECT)
      .eq("viewpoint_id", viewpointId)
      // Newest reviews first, matching the order the list is displayed in
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        // Ignore the result if this effect is stale (id changed or component unmounted)
        if (!active) return;
        // On error show the load failure message, otherwise store the rows
        if (error) setLoadError("Could not load reviews for this viewpoint.");
        // Store the loaded reviews, or an empty list when the query returned no data
        else setReviews((data ?? []) as ViewpointReview[]);
        // Loading is finished whether the query succeeded or failed
        setLoading(false);
      });
    // Cleanup: mark this effect run as stale when the viewpoint changes or the page unmounts
    return () => {
      active = false;
    };
  }, [viewpointId]);

  // Block: form submit handler; validates the draft, then upserts the signed-in user's review
  async function submitReview(event: FormEvent<HTMLFormElement>) {
    // Stop the browser's default form post so the review is saved through Supabase here
    event.preventDefault();
    // Ignore the submit if the user is not signed in or a save is already in progress
    if (auth.status !== "signed-in" || submitting) return;
    // Trimmed comment text, used for both validation and the saved value
    const trimmedComment = formComment.trim();
    // Rating must be a whole number from 1 to 5 before anything is sent to the database
    if (!Number.isInteger(formRating) || formRating < 1 || formRating > 5) {
      // Show the rating problem to the user and stop
      setFormError("Choose a rating from 1 to 5 stars.");
      return;
    }
    // Comment must be non-empty and within the length limit after trimming
    if (!trimmedComment || trimmedComment.length > COMMENT_MAX_LENGTH) {
      // Show the comment problem to the user and stop
      setFormError("Write a comment between 1 and 1,000 characters.");
      return;
    }

    // Lock the form while the save runs
    setSubmitting(true);
    // Clear the previous form error before trying again
    setFormError("");
    // Clear the previous success notice too
    setNotice("");
    // Display name from auth metadata; it may be missing or not a string
    const metadataName = auth.user.user_metadata?.display_name;
    // Author name stored on the review card, derived from the metadata above
    const authorName =
      typeof metadataName === "string" && metadataName.trim()
        ? metadataName.trim().slice(0, 100)
        // Fallback author name when the user has no display name set
        : "ViewFinder member";
    // Block: upsert keyed on viewpoint and user, so an edit replaces the user's old row
    const { data, error } = await createSupabaseBrowserClient()
      .from("viewpoint_reviews")
      .upsert(
        {
          viewpoint_id: viewpointId,
          user_id: auth.user.id,
          rating: formRating,
          comment: trimmedComment,
          author_name: authorName,
          // Set updated_at on each save so the card shows when the review was last changed
          updated_at: new Date().toISOString(),
        },
        { onConflict: "viewpoint_id,user_id" },
      )
      // Return the saved row with the server's values, so the list can show it immediately
      .select(REVIEW_SELECT)
      .single();

    // Save failed: show a generic retry message and keep the draft, so nothing the user typed is lost
    if (error) {
      setFormError("Your review could not be saved. Please try again.");
    } else {
      // Cast the returned row to the review type so it can be placed in the list
      const savedReview = data as ViewpointReview;
      // Block: replace this user's old row in local state with the saved row, then sort newest first
      setReviews((current) => {
        // Drop any older copy of this user's review so only the saved version is listed
        const next = current.filter(
          (review) => review.user_id !== savedReview.user_id,
        );
        // Sort newest first by created_at, the same order the initial load uses
        return [savedReview, ...next].sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        );
      });
      // Refill the comment with the trimmed text that was actually stored
      setComment(savedReview.comment);
      // Refill the rating with the value that was actually stored
      setRating(savedReview.rating);
      // Draft now matches the saved review, so the form reads from the saved values again
      setDraftEdited(false);
      // ownReview is still the pre-save value, so a first post reads as posted, not updated
      setNotice(
        ownReview
          ? "Your review has been updated."
          : "Your review has been posted.",
      );
    }
    // Release the form lock whether or not the save worked
    setSubmitting(false);
  }

  // Block: JSX for the section; heading row, average badge, signed-in form or sign-in link, list
  return (
    <section className="review-section" aria-labelledby="reviews-heading">
      {/* Heading row: title and eyebrow on the left, average badge on the right */}
      <div className="review-heading-row">
        <div>
          {/* Small eyebrow label above the heading */}
          <p className="eyebrow">Community notes</p>
          <h2 id="reviews-heading">Reviews</h2>
        </div>
        {/* Average badge only appears once there is at least one review */}
        {reviews.length > 0 && (
          <div
            className="review-summary"
            // Screen reader summary of the average and count; the visible stars are decorative
            aria-label={`${averageRating.toFixed(1)} out of 5 stars, ${reviews.length} reviews`}
          >
            <Star size={18} fill="currentColor" aria-hidden="true" />
            {/* Average shown to one decimal place */}
            <strong>{averageRating.toFixed(1)}</strong>
            <span>({reviews.length})</span>
          </div>
        )}
      </div>

      {/* Block: signed-in branch shows the review form; signed-out branch shows a sign-in prompt */}
      {auth.status === "signed-in" ? (
        // Form submit runs submitReview, which validates the draft and saves it
        <form className="review-form" onSubmit={submitReview}>
          {/* Heading switches between posting a first review and editing an existing one */}
          <h3>{ownReview ? "Edit your review" : "Share your experience"}</h3>
          {/* Disable the rating controls while a save is running */}
          <fieldset className="review-rating" disabled={submitting}>
            <legend>Your rating</legend>
            <div
              className="review-stars"
              role="group"
              aria-label="Choose a rating"
            >
              {/* Block: five star buttons, one per rating value from 1 to 5 */}
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  // Accessible name such as "3 stars", since the star icons carry no text on their own
                  aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                  // Marks the currently chosen rating for assistive technology
                  aria-pressed={formRating === value}
                  // Stars up to the chosen rating are styled as selected
                  className={
                    value <= formRating ? "review-star selected" : "review-star"
                  }
                  key={value}
                  onClick={() => {
                    // Mark the draft as edited, so a saved review no longer overwrites what the user chose
                    setDraftEdited(true);
                    // Store the chosen rating in form state; nothing is saved until submit
                    setRating(value);
                  }}
                  type="button"
                >
                  {/* Block: star icon, filled up to the current rating and outlined above it */}
                  <Star
                    size={23}
                    fill={value <= formRating ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </fieldset>
          {/* Label for the comment box, linked to the textarea by id so screen readers announce it */}
          <label
            className="review-comment-label"
            // Points the label at the textarea id below
            htmlFor={`review-comment-${viewpointId}`}
          >
            Your comment
          </label>
          {/* Block: comment textarea, bound to the draft and capped at the maximum length */}
          <textarea
            // Id is suffixed with the viewpoint id so several review sections on one page stay unique
            id={`review-comment-${viewpointId}`}
            className="review-comment"
            value={formComment}
            onChange={(event) => {
              // Typing marks the draft as edited so the saved review stops overwriting the text
              setDraftEdited(true);
              // Keep the typed text in the comment draft state
              setComment(event.target.value);
            }}
            // Browser enforces the 1000 character limit while the user types
            maxLength={COMMENT_MAX_LENGTH}
            rows={4}
            placeholder="What should other visitors know?"
            // Browser blocks submitting an empty comment
            required
          />
          {/* Block: footer row with the live character counter and the submit button */}
          <div className="review-form-footer">
            <span>
              {/* Live character count of the draft, out of the shared limit */}
              {formComment.length}/{COMMENT_MAX_LENGTH}
            </span>
            {/* Submit button; its label and disabled state follow the save progress */}
            <button
              className="review-submit"
              type="submit"
              // Disabled while saving, which stops duplicate posts
              disabled={submitting}
            >
              {/* Label: saving, updating an existing review, or posting a new one */}
              {submitting
                ? "Saving…"
                : ownReview
                  ? "Update review"
                  : "Post review"}
            </button>
          </div>
          {/* Validation or save error shown below the form, announced as an alert */}
          {formError && (
            <p className="review-error" role="alert">
              {formError}
            </p>
          )}
          {/* Success notice after a save, announced as a status update */}
          {notice && (
            <p className="review-notice" role="status">
              {notice}
            </p>
          )}
        </form>
      // Signed-out visitors see a sign-in link instead of the form
      ) : auth.status === "signed-out" ? (
        <p className="review-sign-in">
          {/* Link to the login page for signing in before writing a review */}
          <Link
            // Encoded next parameter sends the user back to this viewpoint after signing in
            href={`/login?next=${encodeURIComponent(`/viewpoints/${viewpointId}`)}`}
          >
            Sign in
          </Link>{" "}
          to write a review.
        </p>
      ) : null}

      {/* Block: review list; aria-live announces changes to screen reader users politely */}
      <div className="review-list" aria-live="polite">
        {/* While the first fetch runs, show a loading message instead of an empty list */}
        {loading ? (
          <p className="review-muted">Loading reviews…</p>
        // If the load failed, show the error instead of the empty-state message
        ) : loadError ? (
          <p className="review-error" role="alert">
            {loadError}
          </p>
        // No reviews yet: show a call to action instead of an empty list
        ) : reviews.length === 0 ? (
          <p className="review-muted">
            No reviews yet. Be the first to share your experience.
          </p>
        ) : (
          // One card per review, keyed by user id so each reviewer appears only once
          reviews.map((review) => (
            <article className="review-card" key={review.user_id}>
              {/* Block: single review card with author, last updated date, stars and comment text */}
              <div className="review-card-top">
                <strong>{review.author_name}</strong>
                {/* Last updated date, with the machine-readable timestamp in dateTime */}
                <time dateTime={review.updated_at}>
                  {new Date(review.updated_at).toLocaleDateString()}
                </time>
              </div>
              {/* Read-only star row for this review's rating, with a text label for screen readers */}
              <div
                className="review-card-stars"
                aria-label={`${review.rating} out of 5 stars`}
              >
                {/* Builds five star icons, filled up to the review's rating */}
                {Array.from({ length: 5 }, (_, index) => (
                  <Star
                    key={index}
                    size={14}
                    // Filled star for each step up to the rating, outlined for the rest
                    fill={index < review.rating ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                ))}
              </div>
              {/* Comment is rendered as plain text, so any markup typed by a reviewer is shown as text */}
              <p>{review.comment}</p>
            </article>
          ))
        )}
      </div>
    </section>
  // Returns the whole review section as one element
  );
}
