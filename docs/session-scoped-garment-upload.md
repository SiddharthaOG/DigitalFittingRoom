# Session-scoped custom garment uploads

## Overview

Act III supports two mutually exclusive garment sources:

- A garment from the shared catalogue (garment_id).
- A custom image uploaded for the current fitting session (session_garment_id).

A custom garment is private to the session that created it. It is not inserted into the shared garments catalogue and is not a permanent wardrobe item.

## Upload contract

Create a person session:

POST /sessions

The request requires consent: true. The person image is uploaded through the existing provider image-upload flow when real Clothsy mode is enabled.

Upload a custom garment:

POST /sessions/{session_id}/garments

Multipart fields:

| Field | Required | Limit |
|---|---:|---:|
| file | Yes | JPEG/PNG, 4 MB maximum |
| title | Yes | 1–120 characters |
| sizes | Yes | JSON string array or comma-separated values; 1–20 labels |
| brand | No | 120 characters |
| category | No | 80 characters |
| style_tag | No | 120 characters |
| size_chart | No | JSON object |

The backend decodes and verifies the image with Pillow, checks its detected format against the declared MIME type and filename extension, and rejects corrupt or oversized images. It limits images to 40 megapixels.

List custom garments for an active, consented session:

GET /sessions/{session_id}/garments

Responses contain the session garment UUID and user-visible metadata. They do not expose Clothsy provider image IDs.

## Try-on request

The request to POST /tryons must supply exactly one garment source:

- garment_id for a catalogue garment, or
- session_garment_id for a custom garment.

The optional selected_size field is validated against the selected garment's stored size list and persisted with the try-on record. It is application metadata; the documented Clothsy create-try-on contract does not accept a size field.

The backend verifies that a custom garment belongs to the same session as the try-on. It ignores client-supplied provider IDs and obtains the provider image ID from the stored session garment record.

## Clothsy behavior

In real provider mode, the uploaded garment bytes are sent to Clothsy through the existing POST /images client. The returned provider image ID and exact expiresAt are persisted in session_garments and the provider_image_cache (image_kind='garment').

Identical image bytes can reuse an unexpired cache entry. Expired references are not used for a new try-on. The provider image ID remains server-side and is the exact garmentImageId supplied to POST /tryons.

The image bytes themselves are not stored in PostgreSQL. The database stores a SHA-256 hash, metadata, provider reference, and expiry. Session deletion cascades to session garments; deleting a session garment cascades to its dependent try-on record so the exclusive garment-source constraint remains valid.

## Mock mode and testing

With USE_MOCK_CLOTHSY=true:

- No Clothsy request is made.
- Upload validation and session ownership are still exercised.
- A deterministic mock provider image reference is stored.
- The try-on completes through the existing mock result flow.
- The result must be described as a mock preview, not a Clothsy-generated output.

Automated tests use fake provider clients and in-memory database fakes. They must never use production Clothsy credentials.

## Release safety

Migration 0004_session_garments.sql is additive but must be reviewed and tested against an isolated database before any deployment. Keep production USE_MOCK_CLOTHSY=true until the existing Clothsy release runbook's schema, provisioning, readiness, and single-smoke-test gates have been completed.

The configured Clothsy credential previously inspected for this project was identified as live/production, and no separate sandbox origin had been verified. Do not use it for test runs or switch production to real mode as part of feature development.
