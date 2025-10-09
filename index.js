import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import cron from "node-cron";
import fetch from "node-fetch";

import { drawWinnerAuto } from "./controllers/gwsController.js";
import referralsRoute from "./routes/referrals.js";
import gwsRoutes from "./routes/gwsRoutes.js";
import slotCallRoutes from "./routes/slotCallRoutes.js";
import { verifyToken, isAdmin } from "./middleware/auth.js";
import { User } from "./models/User.js";
import { SlotCall } from "./models/SlotCall.js";
import GWS from "./models/GWS.js";

dotenv.config();

const app = express();
const PORT = 3000;

// 🕐 Schedule auto draw
cron.schedule("* * * * *", async () => {
	console.log("Running giveaway auto-draw job...");
	const now = new Date();

	try {
		const giveawaysToDraw = await GWS.find({
			state: "active",
			endTime: { $lte: now },
		}).populate("participants");

		for (const gws of giveawaysToDraw) {
			await drawWinnerAuto(gws);
			console.log(`Giveaway ${gws._id} winner drawn automatically.`);
		}
	} catch (err) {
		console.error("Error during auto draw:", err);
	}
});

// Logging middleware
app.use((req, res, next) => {
	console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
	const originalSend = res.send;
	res.send = function (body) {
		console.log(
			`[${new Date().toISOString()}] Response Headers:`,
			res.getHeaders()
		);
		return originalSend.call(this, body);
	};
	next();
});

// CORS setup
const allowedOrigins = [
	"http://localhost:5173",
	"https://likethacheese.vercel.app",
	"https://likethacheesedata-production.up.railway.app",
	"https://www.likethacheese.com",
];

app.use(
	cors({
		origin: (origin, callback) => {
			if (!origin || allowedOrigins.includes(origin))
				return callback(null, true);
			callback(new Error("CORS policy: This origin is not allowed"));
		},
		methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
		allowedHeaders: ["Content-Type", "Authorization"],
		credentials: true,
	})
);

app.use(express.json());

// MongoDB connect
mongoose
	.connect(process.env.MONGO_URI)
	.then(() => console.log("✅ MongoDB connected"))
	.catch((err) => console.error("❌ MongoDB connection error:", err));

// Routes
app.use("/api/referrals", referralsRoute);
app.use("/api/slot-calls", slotCallRoutes);
app.use("/api/gws", gwsRoutes);

// Auth endpoints
app.post("/api/auth/register", async (req, res) => {
	const { kickUsername, rainbetUsername, password, confirmPassword } = req.body;
	if (password !== confirmPassword)
		return res.status(400).json({ message: "Passwords do not match." });

	const existing = await User.findOne({ kickUsername });
	const existingRainbet = await User.findOne({ rainbetUsername });
	if (existing || existingRainbet)
		return res.status(400).json({ message: "Username already exists." });

	const hashed = await bcrypt.hash(password, 10);
	const newUser = new User({ kickUsername, rainbetUsername, password: hashed });
	await newUser.save();

	res.status(201).json({ message: "User registered." });
});

app.post("/api/auth/login", async (req, res) => {
	const { kickUsername, password } = req.body;
	const user = await User.findOne({ kickUsername });
	if (!user) return res.status(404).json({ message: "User not found." });

	const match = await bcrypt.compare(password, user.password);
	if (!match) return res.status(401).json({ message: "Invalid credentials." });

	const token = jwt.sign(
		{ id: user._id, role: user.role, kickUsername: user.kickUsername },
		process.env.JWT_SECRET,
		{ expiresIn: "7d" }
	);

	res.json({
		token,
		user: { id: user._id, kickUsername: user.kickUsername, role: user.role },
	});
});

// Affiliates route
app.get("/api/affiliates", async (req, res) => {
	const { start_at, end_at } = req.query;

	if (!start_at || !end_at) {
		return res
			.status(400)
			.json({ error: "Missing start_at or end_at parameter" });
	}

	const url = `https://services.rainbet.com/v1/external/affiliates?start_at=${start_at}&end_at=${end_at}&key=${process.env.RAINBET_API_KEY}`;

	try {
		const response = await fetch(url);
		const content = await response.text();
		if (!response.ok) throw new Error(content);
		res.json(JSON.parse(content));
	} catch (error) {
		res.status(500).json({ error: "Failed to fetch affiliates data" });
	}
});

app.listen(PORT, () =>
	console.log(`✅ Server running on http://localhost:${PORT}`)
);
