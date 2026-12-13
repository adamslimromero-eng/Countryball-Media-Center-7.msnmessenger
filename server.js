const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");

if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(
    DB_FILE,
    JSON.stringify({ news: [], posts: [], media: [], pictochat: [] }, null, 2)
  );
}

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch (e) {
    return { news: [], posts: [], media: [], pictochat: [] };
  }
}

function writeDb(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".txt": "text/plain; charset=utf-8"
  };
  return map[ext] || "application/octet-stream";
}

function parseJsonBody(req, callback) {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk.toString("utf8");
    if (body.length > 60 * 1024 * 1024) {
      req.destroy();
    }
  });
  req.on("end", () => {
    try {
      callback(null, body ? JSON.parse(body) : {});
    } catch (err) {
      callback(err);
    }
  });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && urlPath === "/api/state") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(readDb()));
    return;
  }

  if (req.method === "POST" && urlPath === "/api/news") {
    return parseJsonBody(req, (err, payload) => {
      if (err || !payload.title || !payload.body) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: "Titre et texte requis" }));
      }
      const db = readDb();
      const item = {
        id: "news_" + Date.now(),
        platform: payload.platform || "Wii",
        title: payload.title,
        body: payload.body,
        thumbUrl: payload.thumbUrl || ""
      };
      db.news.unshift(item);
      writeDb(db);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, item }));
    });
  }

  if (req.method === "POST" && urlPath === "/api/posts") {
    return parseJsonBody(req, (err, payload) => {
      if (err || !payload.title || !payload.body) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: "Titre et texte requis" }));
      }
      const db = readDb();
      const item = {
        id: "post_" + Date.now(),
        room: payload.room || "Rooms",
        title: payload.title,
        body: payload.body
      };
      db.posts.unshift(item);
      writeDb(db);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, item }));
    });
  }

  if (req.method === "POST" && urlPath === "/api/pictochat") {
    return parseJsonBody(req, (err, payload) => {
      if (err || !payload.text) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: "Message vide" }));
      }
      const db = readDb();
      const msg = {
        id: "picto_" + Date.now(),
        author: payload.author || "Mii",
        text: payload.text
      };
      db.pictochat.push(msg);
      if (db.pictochat.length > 80) {
        db.pictochat = db.pictochat.slice(-80);
      }
      writeDb(db);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, item: msg }));
    });
  }

  if (req.method === "POST" && urlPath === "/api/upload") {
    return parseJsonBody(req, (err, payload) => {
      if (err || !payload.fileName || !payload.base64Data) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify({ error: "Fichier invalide" }));
      }

      const safeName = path.basename(payload.fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
      const storedName = Date.now() + "_" + safeName;
      const diskPath = path.join(UPLOADS_DIR, storedName);

      const base64Clean = payload.base64Data.indexOf(",") !== -1
        ? payload.base64Data.split(",")[1]
        : payload.base64Data;

      const buffer = Buffer.from(base64Clean, "base64");
      fs.writeFileSync(diskPath, buffer);

      const db = readDb();
      const mediaItem = {
        id: "file_" + Date.now(),
        category: payload.category || "downloadable",
        platform: payload.platform || "Wii",
        title: payload.title || safeName,
        name: safeName,
        size: buffer.length,
        url: "/uploads/" + encodeURIComponent(storedName)
      };
      db.media.unshift(mediaItem);
      writeDb(db);

      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, item: mediaItem }));
    });
  }

  if (req.method === "GET" && urlPath.indexOf("/uploads/") === 0) {
    const reqFile = decodeURIComponent(urlPath.replace("/uploads/", ""));
    const targetFile = path.join(UPLOADS_DIR, path.basename(reqFile));
    if (fs.existsSync(targetFile) && fs.statSync(targetFile).isFile()) {
      res.writeHead(200, { "Content-Type": getMimeType(targetFile) });
      fs.createReadStream(targetFile).pipe(res);
    } else {
      res.writeHead(404);
      res.end("Fichier introuvable");
    }
    return;
  }

  const fileRel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, path.normalize(fileRel));

  if (filePath.indexOf(PUBLIC_DIR) === 0 && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    res.writeHead(200, { "Content-Type": getMimeType(filePath) });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 - Non trouvé");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Serveur Wii / Nintendo Channel / PictoChat lancé sur http://localhost:" + PORT);
});