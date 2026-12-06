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

type NearMePanelProps = {
  origin: Coordinates | null;
  radius: number;
  resultCount: number;
  onRadiusChange: (miles: number) => void;
  onSearch: (origin: Coordinates) => void;
  onShowResults: () => void;
  onClear: () => void;
  onClose: () => void;
};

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
  const [latitude, setLatitude] = useState(origin ? String(origin.latitude) : "");
  const [longitude, setLongitude] = useState(origin ? String(origin.longitude) : "");
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);
  // Bumped to ignore a location reply that arrives after the user moved on.
  const requestRef = useRef(0);

  useEffect(() => {
    return () => {
      requestRef.current += 1;
    };
  }, []);

  function cancelLocating() {
    requestRef.current += 1;
    setLocating(false);
  }

  function useMyLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("This browser can't share your location. Enter coordinates instead.");
      return;
    }

    const request = ++requestRef.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== requestRef.current) return;
        setLocating(false);
        const parsed = parseCoordinates(
          coords.latitude.toFixed(6),
          coords.longitude.toFixed(6),
        );
        if (!parsed.ok) {
          setError("Your browser returned an invalid location. Enter coordinates instead.");
          return;
        }
        setLatitude(String(parsed.value.latitude));
        setLongitude(String(parsed.value.longitude));
        onSearch(parsed.value);
      },
      (failure) => {
        if (request !== requestRef.current) return;
        setLocating(false);
        setError(geolocationErrorMessage(failure.code));
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    cancelLocating();
    const result = parseCoordinates(latitude, longitude);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError("");
    onSearch(result.value);
  }

  return (
    <section aria-labelledby="near-me-title" className="near-me-panel">
      <div className="near-me-heading">
        <h2 id="near-me-title">Near Me</h2>
        <button aria-label="Close Near Me" className="icon-button" onClick={onClose} type="button">
          <X aria-hidden="true" size={16} />
        </button>
      </div>

      <button
        aria-busy={locating}
        aria-live="polite"
        className="near-me-locate"
        disabled={locating}
        onClick={useMyLocation}
        type="button"
      >
        <LocateFixed aria-hidden="true" size={15} />
        {locating ? "Finding you…" : "Use my location"}
      </button>

      <form noValidate onSubmit={submit}>
        <div className="near-me-coordinates">
          <label>
            Latitude
            <Input
              inputMode="text"
              onChange={(event) => {
                cancelLocating();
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
              onChange={(event) => {
                cancelLocating();
                setLongitude(event.target.value);
              }}
              placeholder="-95.2359"
              value={longitude}
            />
          </label>
        </div>

        <label className="near-me-radius">
          <span>
            Radius <strong>{radius} miles</strong>
          </span>
          <input
            aria-valuetext={`${radius} miles`}
            max={RADIUS_MAX_MILES}
            min={RADIUS_MIN_MILES}
            onChange={(event) => onRadiusChange(Number(event.target.value))}
            step={1}
            type="range"
            value={radius}
          />
        </label>

        {error && <InlineError message={error} />}

        <Button type="submit">Find places</Button>
      </form>

      {origin && (
        <div className="near-me-summary">
          <p role="status">
            {resultCount} {resultCount === 1 ? "place" : "places"} within {radius} miles
          </p>
          <button className="near-me-show" onClick={onShowResults} type="button">
            Show list
          </button>
          <button onClick={onClear} type="button">
            Clear
          </button>
        </div>
      )}
    </section>
  );
}