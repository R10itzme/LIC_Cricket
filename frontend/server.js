// Static web server for LIC Cricket app
// Serves the pre-built Expo web export (in ./dist) on port 3000.
// Mirrors the route mapping used by FastAPI when it serves the same files.
// API requests (/api/*) are routed by the platform ingress to the FastAPI
// backend on port 8001, so this server only handles the SPA shell.

const path = require("path");
const express = require("express");

const PORT = parseInt(process.env.PORT || "3000", 10);
const HOST = process.env.HOST || "0.0.0.0";
const DIST = path.join(__dirname, "dist");

const PAGE_MAP = {
  "": "index.html",
  vote: "vote.html",
  admin: "admin.html",
  captains: "captains.html",
  _sitemap: "_sitemap.html",
};

const app = express();

// Serve hashed JS/asset bundles produced by `expo export`
app.use("/_expo", express.static(path.join(DIST, "_expo"), { maxAge: "1y", immutable: true }));
app.use("/assets", express.static(path.join(DIST, "assets"), { maxAge: "1y", immutable: true }));

app.get("/favicon.ico", (req, res) => {
  res.sendFile(path.join(DIST, "favicon.ico"));
});

// Expo router pages
app.get("*", (req, res) => {
  const clean = req.path.replace(/^\/+|\/+$/g, "").split("?")[0];
  const target = PAGE_MAP[clean];
  if (target) {
    return res.sendFile(path.join(DIST, target));
  }
  // Try a literal file (rare)
  const literal = path.join(DIST, clean);
  if (literal.startsWith(DIST)) {
    return res.sendFile(literal, (err) => {
      if (err) {
        const notFound = path.join(DIST, "+not-found.html");
        res.status(404).sendFile(notFound, (err2) => {
          if (err2) res.status(404).sendFile(path.join(DIST, "index.html"));
        });
      }
    });
  }
  res.sendFile(path.join(DIST, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`LIC Cricket web server listening on http://${HOST}:${PORT}`);
});
