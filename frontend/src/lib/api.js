// This file talks to the backend's HTTP API. Every request sends the user's Cognito ID token.

import { getIdToken } from "./auth";

const API_URL = import.meta.env.VITE_API_URL;

// Sends one request and returns the JSON response. If the backend says something is wrong
// (like a 400 with { "error": "..." }), it throws an error with that message
async function request(method, path, body) {
  const token = await getIdToken();
  const response = await fetch(API_URL + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  // 204 means it worked but there's nothing to read (like after a delete)
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

// Compositions (saved recordings)
export const saveComposition = (recording) => request("POST", "/compositions", recording);
export const listCompositions = () => request("GET", "/compositions");
export const getComposition = (id) => request("GET", `/compositions/${encodeURIComponent(id)}`);
export const deleteComposition = (id) => request("DELETE", `/compositions/${encodeURIComponent(id)}`);

// Gesture mappings (the user's preferences)
export const getMappings = () => request("GET", "/mappings");
export const saveMappings = (mapping) => request("PUT", "/mappings", mapping);
