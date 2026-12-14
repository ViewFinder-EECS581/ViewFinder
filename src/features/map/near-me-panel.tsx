/*
 * Program: EECS 581 Project - ViewFinder
 * File: src/features/map/near-me-panel.tsx
 * Description: Side panel for finding places near a point, either from typed coordinates or the device location, with a radius slider and a result summary.
 * Inputs: Current origin, radius, result count, and callbacks for radius change, search, showing results, clearing and closing.
 * Outputs: Renders the panel and calls the parent callbacks with validated coordinates or a new radius; shows errors inline.
 * Author: Heidi Schieb
 * Collaborators: None
 * Other sources: Claude Code (AI assistant), React documentation, Lucide icons documentation
 * Creation date: 2026-12-03
 */

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LocateFixed, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/ui/inline-error";
import { Input } from "@/components/ui/input";
import {
  parseCoordinates,
  RADIUS_MAX_MILES,
  RADIUS_MIN_MILES,
  type Coordinates,
  geolocationErrorMessage,
} from "@/features/map/near-me";

// Block: props for the Near Me panel, which passes user input up to the map screen.
type NearMePanelProps = {
  // Current search origin, or null when no search is active.
  origin: Coordinates | null;
  // Search radius in miles, held by the parent so the map and panel agree.
  radius: number;
  // Number of places found by the current search, shown in the summary line.
  resultCount: number;
  // Called as the slider moves so the parent can rerun the search with the new radius.
  onRadiusChange: (miles: number) => void;
  // Called with validated coordinates when a search starts.
  onSearch: (origin: Coordinates) => void;
  // Opens the list view of the current results.
  onShowResults: () => void;
  // Clears the current search.
  onClear: () => void;
  // Closes the panel.
  onClose: () => void;
};

// Block: side panel for searching nearby places by coordinates or by the device location.
export function NearMePanel({
  origin,
  radius,
  resultCount,
  onRadiusChange,
  onSearch,
  onShowResults,
  onClear,
  onClose,
}: NearMePanelProps) {
  // The panel unmounts when closed, so start from the active search, if any.
  // Latitude text, seeded from the active origin so reopening the panel keeps the current search.
  const [latitude, setLatitude] = useState(origin ? String(origin.latitude) : "");
  // Longitude text, seeded the same way as latitude.
  const [longitude, setLongitude] = useState(origin ? String(origin.longitude) : "");
  // Message shown under the form when input or location fails; empty means no error.
  const [error, setError] = useState("");
  // True while the browser is looking up the device location, which disables the locate button.
  const [locating, setLocating] = useState(false);
  // Bumped to ignore a location reply that arrives after the user moved on.
  // Counter that identifies the latest location request so stale replies can be ignored.
  const requestRef = useRef(0);

  // Block: when the panel unmounts, bumps the counter so any location reply still in flight is ignored.
  useEffect(() => {
    return () => {
      // Invalidates pending location requests once the panel is gone.
      requestRef.current += 1;
    };
  }, []);

  // Block: stops waiting for a location reply and clears the loading state.
  function cancelLocating() {
    // Changing the counter makes any pending location callback return early.
    requestRef.current += 1;
    // Clears the loading flag so the locate button can be used again right away.
    setLocating(false);
  }

  // Block: asks the browser for the device position and runs a search with it.
  function useMyLocation() {
    // Clears any earlier error before a new attempt.
    setError("");
    // Some browsers and insecure pages have no geolocation API, so this shows a message and stops.
    if (!navigator.geolocation) {
      setError("This browser can't share your location. Enter coordinates instead.");
      // Nothing else can be done without the API, so the function returns here.
      return;
    }

    // Takes a new request number, which marks this as the latest location request.
    const request = ++requestRef.current;
    // Shows the loading state while the browser looks up the device position.
    setLocating(true);
    // Asks the browser for the position; success and failure have their own callbacks.
    navigator.geolocation.getCurrentPosition(
      // Success handler receives the coordinates the browser found.
      ({ coords }) => {
        // Ignores the reply if the user has typed, searched or closed the panel since asking.
        if (request !== requestRef.current) return;
        // Stops the loading state now that a usable reply has arrived.
        setLocating(false);
        // Validates the browser's numbers after rounding to six decimals, the same precision as typed input.
        const parsed = parseCoordinates(
          coords.latitude.toFixed(6),
          coords.longitude.toFixed(6),
        );
        // Browsers can rarely return out-of-range values; report that instead of searching.
        if (!parsed.ok) {
          setError("Your browser returned an invalid location. Enter coordinates instead.");
          return;
        }
        // Fills the text fields with the detected position so the user can see what was used.
        setLatitude(String(parsed.value.latitude));
        setLongitude(String(parsed.value.longitude));
        // Runs the search at the detected position.
        onSearch(parsed.value);
      },
      // Failure handler for a failed location request, such as permission denied or a timeout.
      (failure) => {
        // Ignores failures from requests that were already superseded.
        if (request !== requestRef.current) return;
        setLocating(false);
        // Maps the browser error code to a message that tells the user what to do next.
        setError(geolocationErrorMessage(failure.code));
      },
      // Gives up after 10 seconds and accepts a cached position up to a minute old.
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  // Block: handles the manual coordinate form, validating the typed values before searching.
  function submit(event: FormEvent) {
    // Stops the browser from reloading the page on submit.
    event.preventDefault();
    // Cancels any device lookup so a later reply cannot overwrite the typed search.
    cancelLocating();
    // Validates the typed latitude and longitude text.
    const result = parseCoordinates(latitude, longitude);
    // Shows the validation error and stops, so no search runs with bad input.
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Clears the error once the input is valid.
    setError("");
    // Hands the validated coordinates to the parent, which runs the search.
    onSearch(result.value);
  }

  // Block: panel markup with heading, locate button, coordinate form, radius slider and result summary.
  return (
    // Labelled region so screen reader users can find the panel by its name.
    <section aria-labelledby="near-me-title" className="near-me-panel">
      <div className="near-me-heading">
        {/* Visible panel title, which the section above is labelled with. */}
        <h2 id="near-me-title">Near Me</h2>
        {/* Icon-only close button; the aria-label gives it a readable name. */}
        <button aria-label="Close Near Me" className="icon-button" onClick={onClose} type="button">
          <X aria-hidden="true" size={16} />
        </button>
      </div>

      {/* Block: the Use my location button, which turns into a status label while the lookup runs. */}
      <button
        // Tells assistive technology the button is waiting on a location lookup.
        aria-busy={locating}
        // Announces the change from the idle label to the finding label politely.
        aria-live="polite"
        className="near-me-locate"
        // Stops a second lookup from starting while one is already running.
        disabled={locating}
        // Starts the device location lookup.
        onClick={useMyLocation}
        type="button"
      >
        <LocateFixed aria-hidden="true" size={15} />
        {locating ? "Finding you…" : "Use my location"}
      </button>

      <form noValidate onSubmit={submit}>
        {/* Block: manual coordinate inputs as plain text, so decimals and minus signs are accepted as typed. */}
        <div className="near-me-coordinates">
          <label>
            Latitude
            <Input
              // Text input mode so the browser keeps the keyboard simple and allows minus signs and decimals.
              inputMode="text"
              // Typing cancels any pending device lookup so it cannot overwrite what the user has typed.
              onChange={(event) => {
                cancelLocating();
                // Stores the typed latitude text as-is; validation waits until the form is submitted.
                setLatitude(event.target.value);
              }}
              placeholder="38.9498"
              value={latitude}
            />
          </label>
          <label>
            Longitude
            <Input
              inputMode="text"
              // Typing in longitude also cancels any pending device lookup.
              onChange={(event) => {
                cancelLocating();
                // Stores the typed longitude text as-is; validation waits until the form is submitted.
                setLongitude(event.target.value);
              }}
              placeholder="-95.2359"
              value={longitude}
            />
          </label>
        </div>

        {/* Block: radius slider, limited to the allowed range of miles. */}
        <label className="near-me-radius">
          <span>
            Radius <strong>{radius} miles</strong>
          </span>
          {/* Native range input, which gives keyboard and screen reader support without extra code. */}
          <input
            // Reads the value with its unit, not as a bare number.
            aria-valuetext={`${radius} miles`}
            max={RADIUS_MAX_MILES}
            min={RADIUS_MIN_MILES}
            // Converts the slider text to a number and passes it up to the parent.
            onChange={(event) => onRadiusChange(Number(event.target.value))}
            // Snaps the slider to whole miles.
            step={1}
            type="range"
            // Shows the radius the parent holds, so the slider stays in sync with the search.
            value={radius}
          />
        </label>

        {/* Block: shows the error message when one exists. */}
        {error && <InlineError message={error} />}

        {/* Block: submit button that runs the manual coordinate search. */}
        <Button type="submit">Find places</Button>
      </form>

      {/* Block: result summary with show list and clear buttons, shown only after a search has run. */}
      {origin && (
        <div className="near-me-summary">
          {/* Live status line with the count, announced to screen readers when it changes. */}
          <p role="status">
            {/* Uses the singular word for exactly one place and the plural otherwise. */}
            {resultCount} {resultCount === 1 ? "place" : "places"} within {radius} miles
          </p>
          {/* Opens the results list view. */}
          <button className="near-me-show" onClick={onShowResults} type="button">
            Show list
          </button>
          {/* Clears the current search in the parent. */}
          <button onClick={onClear} type="button">
            Clear
          </button>
        </div>
      )}
    </section>
  );
}