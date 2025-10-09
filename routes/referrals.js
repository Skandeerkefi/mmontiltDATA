import express from "express";
import axios from "axios";

const router = express.Router();

const API_KEY = "fe1b6bed585e41a09865505626cf0ecc";

router.get("/", async (req, res) => {
  const { startDate, endDate } = req.query;

  const baseUrl = "https://api.yeet.com/concierge/public/affiliate/referrals";
  const url =
    startDate && endDate
      ? `${baseUrl}?startDate=${startDate}&endDate=${endDate}`
      : baseUrl;

  try {
    const response = await axios.get(url, {
      headers: { "x-yeet-api-key": API_KEY },
    });

    res.json(response.data);
  } catch (err) {
    console.error("Error fetching referrals:", err.message);
    res.status(500).json({ error: "Failed to fetch referrals" });
  }
});

export default router;
    