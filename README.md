# Signal Server

A lightweight WebRTC signaling server built with **Express** + **Socket.IO**, ready to deploy on [Render](https://render.com).

Rooms are identified by a **10-digit numeric code** (e.g. `1234567890`).

---

## Deploy on Render

1. Push this project to a GitHub / GitLab repo.
2. In Render, click **New → Web Service** and connect the repo.
3. Set the following:
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
4. Click **Deploy**. Render automatically uses the `PORT` environment variable.

---

## REST API

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Health check |
| `GET` | `/room/:roomId` | Check if a room exists |
| `GET` | `/rooms` | List all active rooms |

---

## Socket.IO Events

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `create-room` | `{ roomId }` | Create a new room. `roomId` must be exactly 10 digits. |
| `join-room` | `{ roomId }` | Join an existing room. |
| `leave-room` | _(none)_ | Leave the current room. |
| `offer` | `{ targetId, offer }` | Send an SDP offer to a specific peer. |
| `answer` | `{ targetId, answer }` | Send an SDP answer to a specific peer. |
| `ice-candidate` | `{ targetId, candidate }` | Send an ICE candidate to a specific peer. |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `peer-joined` | `{ peerId }` | A new peer joined your room. |
| `peer-left` | `{ peerId }` | A peer left your room. |
| `offer` | `{ fromId, offer }` | Incoming SDP offer from a peer. |
| `answer` | `{ fromId, answer }` | Incoming SDP answer from a peer. |
| `ice-candidate` | `{ fromId, candidate }` | Incoming ICE candidate from a peer. |

All `create-room` and `join-room` events use an **acknowledgement callback**:

```js
// Success
{ success: true, roomId, memberCount, peers? }

// Failure
{ success: false, error: "message" }
```

---

## Quick Client Example

```js
import { io } from "socket.io-client";

const socket = io("https://your-render-url.onrender.com");

// Create a room
socket.emit("create-room", { roomId: "1234567890" }, (res) => {
  if (res.success) console.log("Room created!", res);
  else console.error(res.error);
});

// Join a room
socket.emit("join-room", { roomId: "1234567890" }, (res) => {
  if (res.success) {
    console.log("Joined! Existing peers:", res.peers);
    // Initiate WebRTC with each peer in res.peers
  }
});

// Listen for new peers
socket.on("peer-joined", ({ peerId }) => {
  console.log("New peer:", peerId);
  // Create RTCPeerConnection and send offer to peerId
});

// Relay signaling
socket.on("offer", ({ fromId, offer }) => { /* setRemoteDescription, createAnswer */ });
socket.on("answer", ({ fromId, answer }) => { /* setRemoteDescription */ });
socket.on("ice-candidate", ({ fromId, candidate }) => { /* addIceCandidate */ });
```

---

## Local Development

```bash
npm install
npm run dev   # uses nodemon for hot reload
```

Server runs on `http://localhost:3000` by default.
