// ============================================================================
//  Cloudflare Worker — Quản trị + Cào dữ liệu Google Maps (SerpApi) + Cronjob
//  Quán: Hồng Trà Ngô Gia H274 — 203 Tràm Lạc, Đức Lập, Tây Ninh
// ============================================================================

// ---- Thông tin quán --------------------------------------------------------
const PLACE = {
  placeId: "ChIJdXdXRQDVCjERmq2AgSE-7Ww",
  dataId:  "0x310ad50045577775:0x6ced3e218180ad9a",
  name:    "Hồng Trà Ngô Gia H274",
  address: "203 Tràm Lạc, Đức Lập, Tây Ninh, Vietnam",
};

const MAX_PAGES = 14;
const API_KEY_DEFAULT = "27781832fd9609625a1e9db6a8b7a0f5a2449172d7c59ee11983ab9a482cfe97";

// ---- Gọi SerpApi có timeout ------------------------------------------------
async function serpFetch(params, apiKey, timeoutMs = 20000) {
  const u = new URL("https://serpapi.com/search.json");
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  }
  u.searchParams.set("api_key", apiKey);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(u.toString(), { signal: ctrl.signal });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } 
    catch (e) { throw new Error(`SerpApi trả về dữ liệu không phải JSON (HTTP ${res.status})`); }
    
    if (data.error) throw new Error(`SerpApi: ${data.error}`);
    if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);
    return data;
  } catch (e) {
    if (e.name === "AbortError") throw new Error("SerpApi quá thời gian chờ (20s)");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// ---- Chuẩn hoá review ------------------------------------------------------
function mapReview(r, i) {
  const sn = r.extracted_snippet || {};
  const content = r.snippet || sn.original || sn.extracted || "";
  return {
    name: r.user?.name || "Ẩn danh",
    stars: Number(r.rating) || 0,
    time: r.date || "Gần đây",
    content: content || "Không có nội dung",
  };
}

// ---- Lấy toàn bộ dữ liệu quán ----------------------------------------------
async function crawlPlace(apiKey, { pages = MAX_PAGES, hl = "vi", sort = "newestFirst" } = {}) {
  const info = await serpFetch({ engine: "google_maps", place_id: PLACE.placeId, hl, gl: "vn" }, apiKey);
  const place = info.place_results;
  if (!place) throw new Error("Không tìm thấy quán với place_id này");

  const dataId = place.data_id || PLACE.dataId;
  const reviews = [];
  const seen = new Set();
  let token = "";
  let page = 0;

  while (page < pages) {
    const params = { engine: "google_maps_reviews", data_id: dataId, hl, sort_by: sort };
    if (token) params.next_page_token = token;

    const data = await serpFetch(params, apiKey);
    const batch = data.reviews || [];
    for (const r of batch) {
      const key = r.review_id || `${r.user?.name}|${r.iso_date}|${r.rating}`;
      if (seen.has(key)) continue;
      seen.add(key);
      reviews.push(mapReview(r, reviews.length));
    }

    token = data?.serpapi_pagination?.next_page_token || "";
    page++;
    if (!token || batch.length === 0) break;
  }

  return {
    success: true,
    name: place.title || PLACE.name,
    rating: Number(place.rating) || 0,
    totalReviews: Number(place.reviews) || reviews.length,
    reviewsList: reviews,
    updatedAt: new Date().toISOString()
  };
}

export default {
  // ==========================================
  // 1. TỰ ĐỘNG CHẠY NGẦM (CRON JOB)
  // ==========================================
  async scheduled(event, env, ctx) {
    try {
      const apiKey = env.SERPAPI_KEY || API_KEY_DEFAULT;
      const result = await crawlPlace(apiKey);
      
      await env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content")
        .bind(JSON.stringify(result)).run();
        
      console.log("✅ Cron Job: Đã cào và lưu D1 thành công!");
    } catch (e) {
      console.error("❌ Cron Job lỗi:", e.message);
    }
  },

  // ==========================================
  // 2. XỬ LÝ REQUEST TỪ TRÌNH DUYỆT
  // ==========================================
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const getCookie = (name) => {
      const cookieString = request.headers.get("Cookie");
      if (!cookieString) return null;
      const match = cookieString.match(new RegExp("(^| )" + name + "=([^;]+)"));
      return match ? match[2] : null;
    };

    const isLoggedIn = getCookie("admin_token") === "logged_in";
    
    // Danh sách tài khoản
    const ACCOUNTS = {
      "dark": "clone123",
      "huynhhien": "hien123",
      "xuannhi": "nhi123",
      "kimty": "ty123",
      "phuongvy": "vy123",
      "mitchi": "chi123",
      "useradmin274": "user274",
    };

    // --- ĐĂNG NHẬP ---
    if (url.pathname === "/api/login" && request.method === "POST") {
      try {
        const body = await request.json();
        const username = body.username ? String(body.username).toLowerCase().trim() : "";
        
        if (ACCOUNTS[username] && ACCOUNTS[username] === body.password) {
          const headers = new Headers();
          headers.set("Content-Type", "application/json");
          
          // Lưu cookie admin_token (HttpOnly để bảo mật)
          headers.append("Set-Cookie", "admin_token=logged_in; Path=/; HttpOnly; SameSite=Strict");
          
          // Lưu cookie username (Không HttpOnly để JS trang Admin đọc được)
          headers.append("Set-Cookie", `username=${encodeURIComponent(username)}; Path=/; SameSite=Strict`);

          return new Response(JSON.stringify({ success: true }), { headers });
        }
        return new Response(JSON.stringify({ error: "Sai tài khoản!" }), { status: 401 });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400 });
      }
    }

    // --- LẤY DỮ LIỆU TỪ D1 ---
    if (url.pathname === "/api/data" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      try {
        const { results } = await env.DB.prepare("SELECT content FROM data WHERE id = 1").all();
        if (results.length === 0) {
          throw new Error("Chưa có dữ liệu. Hãy đợi Cron Job chạy hoặc gọi /api/google-maps-data một lần.");
        }
        return new Response(results[0].content, { headers: { "Content-Type": "application/json" } });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { "Content-Type": "application/json" } });
      }
    }

    // --- CÀO THỦ CÔNG (Dự phòng) ---
    if (url.pathname === "/api/google-maps-data" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      const apiKey = env.SERPAPI_KEY || API_KEY_DEFAULT;
      try {
        const result = await crawlPlace(apiKey);
        ctx.waitUntil(env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(JSON.stringify(result)).run());
        return new Response(JSON.stringify(result), { headers: { "Content-Type": "application/json" } });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { "Content-Type": "application/json" } });
      }
    }

    // --- LƯU DATA (Tuỳ chọn) ---
    if (url.pathname === "/api/save" && request.method === "POST") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      try {
        const newContent = await request.text();
        await env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(newContent).run();
        return new Response("Đã lưu!", { status: 200 });
      } catch (e) {
        return new Response(e.message, { status: 500 });
      }
    }

    // --- ĐIỀU HƯỚNG ---
    if (url.pathname === "/admin.html" || url.pathname === "/login.html") {
      return new Response("404", { status: 404 });
    }
    
    if (url.pathname === "/admin" || url.pathname === "/admin/") {
      if (!isLoggedIn) return env.ASSETS.fetch(new Request(new URL("/login.html", request.url), request));
      return Response.redirect(new URL("/dashboard", request.url).toString(), 302);
    }
    
    if (url.pathname === "/dashboard") {
      if (!isLoggedIn) return Response.redirect(new URL("/admin", request.url).toString(), 302);
      return env.ASSETS.fetch(new Request(new URL("/admin.html", request.url), request));
    }
    
    if (url.pathname === "/" || url.pathname === "") {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }

    return env.ASSETS.fetch(request);
  },
};
