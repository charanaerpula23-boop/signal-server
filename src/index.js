const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

app.use(cors());
app.use(express.json());

// In-memory room store: roomId -> Set of socket IDs
const rooms = new Map();

// Validate room name: exactly 10 digits
function isValidRoomName(name) {
  return /^\d{10}$/.test(name);
}

// ─── REST endpoints ────────────────────────────────────────────────────────────

// Health check (Render pings this)
app.get("/", (req, res) => {
  res.json({ status: "ok", message: "Signal server is running" });
});

// Check if a room exists
app.get("/room/:roomId", (req, res) => {
  const { roomId } = req.params;
  if (!isValidRoomName(roomId)) {
    return res.status(400).json({ error: "Room name must be exactly 10 digits" });
  }
  const exists = rooms.has(roomId);
  const memberCount = exists ? rooms.get(roomId).size : 0;
  res.json({ exists, roomId, memberCount });
});

// List all active rooms (admin convenience)
app.get("/rooms", (req, res) => {
  const list = [];
  rooms.forEach((members, roomId) => {
    list.push({ roomId, memberCount: members.size });
  });
  res.json({ rooms: list });
});

// ─── Socket.IO signaling ───────────────────────────────────────────────────────

io.on("connection", (socket) => {
  console.log(`[connect]   ${socket.id}`);

  // ── create-room ──────────────────────────────────────────────────────────────
  socket.on("create-room", ({ roomId }, callback) => {
    if (!isValidRoomName(roomId)) {
      return callback({ success: false, error: "Room name must be exactly 10 digits" });
    }
    if (rooms.has(roomId)) {
      return callback({ success: false, error: "Room already exists" });
    }

    rooms.set(roomId, new Set([socket.id]));
    socket.join(roomId);
    socket.data.roomId = roomId;

    console.log(`[create-room] ${socket.id} created room ${roomId}`);
    callback({ success: true, roomId, memberCount: 1 });
  });

  // ── join-room ─────────────────────────────────────────────────────────────────
  socket.on("join-room", ({ roomId }, callback) => {
    if (!isValidRoomName(roomId)) {
      return callback({ success: false, error: "Room name must be exactly 10 digits" });
    }
    if (!rooms.has(roomId)) {
      return callback({ success: false, error: "Room does not exist" });
    }

    const members = rooms.get(roomId);
    const existingPeers = [...members]; // peers already in room

    members.add(socket.id);
    socket.join(roomId);
    socket.data.roomId = roomId;

    // Notify existing peers that a new peer joined
    socket.to(roomId).emit("peer-joined", { peerId: socket.id });

    console.log(`[join-room]  ${socket.id} joined room ${roomId} (${members.size} members)`);
    callback({ success: true, roomId, peers: existingPeers, memberCount: members.size });
  });

  // ── leave-room ────────────────────────────────────────────────────────────────
  socket.on("leave-room", (callback) => {
    leaveRoom(socket);
    if (typeof callback === "function") callback({ success: true });
  });

  // ── WebRTC signaling relay ─────────────────────────────────────────────────────

  // Offer: sender → specific peer
  socket.on("offer", ({ targetId, offer }) => {
    io.to(targetId).emit("offer", { fromId: socket.id, offer });
  });

  // Answer: sender → specific peer
  socket.on("answer", ({ targetId, answer }) => {
    io.to(targetId).emit("answer", { fromId: socket.id, answer });
  });

  // ICE candidate: sender → specific peer
  socket.on("ice-candidate", ({ targetId, candidate }) => {
    io.to(targetId).emit("ice-candidate", { fromId: socket.id, candidate });
  });

  // ── disconnect ────────────────────────────────────────────────────────────────
  socket.on("disconnect", () => {
    console.log(`[disconnect] ${socket.id}`);
    leaveRoom(socket);
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function leaveRoom(socket) {
  const roomId = socket.data.roomId;
  if (!roomId || !rooms.has(roomId)) return;

  const members = rooms.get(roomId);
  members.delete(socket.id);
  socket.leave(roomId);
  socket.data.roomId = null;

  if (members.size === 0) {
    rooms.delete(roomId);
    console.log(`[room-empty] room ${roomId} deleted`);
  } else {
    // Notify remaining peers
    socket.to(roomId).emit("peer-left", { peerId: socket.id });
    console.log(`[leave-room] ${socket.id} left room ${roomId} (${members.size} remaining)`);
  }
}

// ─── Start ────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Signal server listening on port ${PORT}`);
});
