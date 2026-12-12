// ============================================================================
//  Cloudflare Worker — Quản trị + Cào dữ liệu Google Maps + Quản lý Online
// ============================================================================

const PLACE = { placeId: "ChIJdXdXRQDVCjERmq2AgSE-7Ww", dataId: "0x310ad50045577775:0x6ced3e218180ad9a", name: "Hồng Trà Ngô Gia H274" };
const MAX_PAGES = 14;

// DANH SÁCH API KEY DỰ PHÒNG (Sẽ chạy lần lượt từ trên xuống dưới)
const API_KEYS = [
  "27781832fd9609625a1e9db6a8b7a0f5a2449172d7c59ee11983ab9a482cfe97", // Key 1 (Cũ)
  "4a0619e27e98b2cee52b5d2acc8eb4a8626bd0b1e8dc61398b8cc86e6c009593"  // Key 2 (Mới)
];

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
    try { data = JSON.parse(text); } catch (e) { throw new Error(`Lỗi JSON`); }
    if (data.error) throw new Error(`SerpApi: ${data.error}`);
    return data;
  } finally { clearTimeout(timer); }
}

function mapReview(r, i) {
  return {
    name: r.user?.name || "Ẩn danh",
    stars: Number(r.rating) || 0,
    time: r.date || "Gần đây",
    content: r.snippet || "Không có nội dung",
  };
}

// Hàm cào dữ liệu có tích hợp tự động đổi API Key nếu bị lỗi/hết lượt
async function crawlPlace(env) {
  // Gộp key từ biến môi trường (nếu có) và danh sách key mặc định
  const keysToTry = env.SERPAPI_KEY ? [env.SERPAPI_KEY, ...API_KEYS] : API_KEYS;
  
  let lastError = null;

  for (const apiKey of keysToTry) {
    try {
      // Thử cào với Key hiện tại
      const info = await serpFetch({ engine: "google_maps", place_id: PLACE.placeId, hl: "vi", gl: "vn" }, apiKey);
      const place = info.place_results;
      if (!place) throw new Error("Không tìm thấy quán");

      const dataId = place.data_id || PLACE.dataId;
      const reviews = [];
      const seen = new Set();
      let token = "", page = 0;

      while (page < MAX_PAGES) {
        const params = { engine: "google_maps_reviews", data_id: dataId, hl: "vi", sort_by: "newestFirst" };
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

      // Nếu thành công, trả về kết quả luôn
      return { success: true, rating: Number(place.rating) || 0, totalReviews: Number(place.reviews) || reviews.length, reviewsList: reviews, updatedAt: new Date().toISOString() };
      
    } catch (error) {
      console.warn(`API Key kết thúc bằng ...${apiKey.slice(-6)} bị lỗi:`, error.message);
      lastError = error;
      // Vòng lặp sẽ tự động chuyển sang Key tiếp theo
    }
  }

  // Nếu chạy qua hết tất cả các key mà vẫn lỗi
  throw new Error("Tất cả API Key đều đã hết lượt hoặc bị lỗi. Chi tiết: " + (lastError ? lastError.message : ""));
}

// ============================================================================
// CÁC HÀM HỖ TRỢ LƯU ẢNH VÀ DATA LÊN GITHUB
// ============================================================================

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  const chunkSize = 0x8000;
  for (let i = 0; i < len; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function uploadToGithub(env, fileName, base64Content) {
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/images/${fileName}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { 
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`, 
      "User-Agent": "Cloudflare-Worker", 
      "Content-Type": "application/json" 
    },
    body: JSON.stringify({ message: `Upload ${fileName}`, content: base64Content })
  });
  if (!res.ok) throw new Error("Lỗi up ảnh Github");
  const data = await res.json();
  return data.content.download_url;
}

async function saveDataToGithub(env, newOrder) {
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${env.GITHUB_FILE}`;
  const res = await fetch(url, { headers: { "Authorization": `Bearer ${env.GITHUB_TOKEN}`, "User-Agent": "Cloudflare-Worker" } });
  const fileData = await res.json();
  let orders = [];
  if (fileData.content) {
      const content = decodeURIComponent(escape(atob(fileData.content.replace(/\n/g, ""))));
      try { orders = JSON.parse(content); } catch(e) { orders = []; }
  } else {
      orders = [];
  }
  
  orders.unshift(newOrder);

  const putRes = await fetch(url, {
    method: "PUT",
    headers: { "Authorization": `Bearer ${env.GITHUB_TOKEN}`, "User-Agent": "Cloudflare-Worker", "Content-Type": "application/json" },
    body: JSON.stringify({ 
        message: "New order", 
        content: btoa(unescape(encodeURIComponent(JSON.stringify(orders, null, 2)))), 
        sha: fileData.sha || undefined 
    })
  });
  return putRes.ok;
}

export default {
  async scheduled(event, env, ctx) {
    try {
      const result = await crawlPlace(env);
      await env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(JSON.stringify(result)).run();
    } catch (e) { console.error(e); }
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const getCookie = (name) => {
      const cookieString = request.headers.get("Cookie");
      if (!cookieString) return null;
      const match = cookieString.match(new RegExp("(^| )" + name + "=([^;]+)"));
      return match ? match[2] : null;
    };

    const isLoggedIn = getCookie("admin_token") === "logged_in";
    const ACCOUNTS = { "dark": "clone123", "huynhhien": "hien123", "xuannhi": "nhi123", "kimty": "ty123", "phuongvy": "vy123", "mitchi": "chi123", "useradmin274": "user274" };

    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,HEAD,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // 1. ĐĂNG NHẬP
    if (url.pathname === "/api/login" && request.method === "POST") {
      try {
        const body = await request.json();
        const username = body.username ? String(body.username).toLowerCase().trim() : "";
        if (ACCOUNTS[username] && ACCOUNTS[username] === body.password) {
          const headers = new Headers();
          headers.set("Content-Type", "application/json");
          headers.append("Set-Cookie", "admin_token=logged_in; Path=/; HttpOnly; SameSite=Strict");
          headers.append("Set-Cookie", `username=${encodeURIComponent(username)}; Path=/; SameSite=Strict`);
          return new Response(JSON.stringify({ success: true }), { headers });
        }
        return new Response(JSON.stringify({ error: "Sai tài khoản!" }), { status: 401 });
      } catch (e) { return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400 }); }
    }

    // 2. HEARTBEAT
    if (url.pathname === "/api/heartbeat" && request.method === "POST") {
      try {
        const body = await request.json();
        const username = body.username;
        if (username) {
          const now = Date.now();
          await env.DB.prepare("INSERT INTO admin_status (username, last_seen) VALUES (?, ?) ON CONFLICT(username) DO UPDATE SET last_seen = excluded.last_seen").bind(username, now).run();
        }
        return new Response("ok");
      } catch (e) { return new Response("error", { status: 500 }); }
    }

    // 3. LẤY DANH SÁCH ADMIN ONLINE
    if (url.pathname === "/api/online-admins" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      try {
        const now = Date.now();
        const activeThreshold = now - 5 * 60 * 1000;
        const { results } = await env.DB.prepare("SELECT username, last_seen FROM admin_status WHERE last_seen > ?").bind(activeThreshold).all();
        return new Response(JSON.stringify(results), { headers: { "Content-Type": "application/json" } });
      } catch (e) { return new Response("error", { status: 500 }); }
    }

    // 4. LẤY DATA ĐÁNH GIÁ
    if (url.pathname === "/api/data" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      try {
        const { results } = await env.DB.prepare("SELECT content FROM data WHERE id = 1").all();
        if (results.length === 0) throw new Error("Chưa có dữ liệu.");
        return new Response(results[0].content, { headers: { "Content-Type": "application/json" } });
      } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500 }); }
    }

    // 5. CÀO THỦ CÔNG (Tự động nhảy API nếu key cũ hết)
    if (url.pathname === "/api/google-maps-data" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      try {
        const result = await crawlPlace(env);
        ctx.waitUntil(env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(JSON.stringify(result)).run());
        return new Response(JSON.stringify(result), { headers: { "Content-Type": "application/json" } });
      } catch (error) { 
        return new Response(JSON.stringify({ error: error.message }), { status: 500 }); 
      }
    }

    // 6. API LƯU ĐƠN HÀNG VÀ ẢNH LÊN GITHUB
    if (url.pathname === "/api/save" && request.method === "POST") {
      try {
        const formData = await request.formData();
        const orderCode = formData.get("orderCode");
        const nameOrPhone = formData.get("nameOrPhone");
        const prize = formData.get("prize");
        const imageFile = formData.get("image");
        const timestamp = new Date().toISOString();

        let imageUrl = "";
        if (imageFile && imageFile.size > 0) {
          const buffer = await imageFile.arrayBuffer();
          const base64 = arrayBufferToBase64(buffer);
          const fileName = `${orderCode}_${Date.now()}.jpg`;
          imageUrl = await uploadToGithub(env, fileName, base64);
        }

        const newOrder = { orderCode, nameOrPhone, prize, imageUrl, timestamp };
        await saveDataToGithub(env, newOrder);

        return new Response(JSON.stringify({ success: true }), { 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { 
          status: 500, headers: corsHeaders 
        });
      }
    }

    // 7. API LẤY DANH SÁCH ĐƠN HÀNG TỪ GITHUB
    if (url.pathname === "/api/orders" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      try {
        const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${env.GITHUB_FILE}`, { 
            headers: { "Authorization": `Bearer ${env.GITHUB_TOKEN}`, "User-Agent": "Cloudflare-Worker" } 
        });
        const fileData = await res.json();
        let content = "[]";
        if (fileData.content) {
            content = decodeURIComponent(escape(atob(fileData.content.replace(/\n/g, ""))));
        }
        return new Response(content, { headers: { "Content-Type": "application/json" } });
      } catch (e) { 
        return new Response("[]", { headers: { "Content-Type": "application/json" } }); 
      }
    }

    // 8. API LẤY TỔNG LƯỢT API CÒN LẠI CỦA TẤT CẢ CÁC KEY
    if (url.pathname === "/api/serpapi-account" && request.method === "GET") {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });
      
      const keysToCheck = env.SERPAPI_KEY ? [env.SERPAPI_KEY, ...API_KEYS] : API_KEYS;
      let totalSearchesLeft = 0;
      let hasError = false;

      for (const key of keysToCheck) {
        try {
          const res = await fetch(`https://serpapi.com/account?api_key=${key}`);
          const data = await res.json();
          if (data && data.total_searches_left !== undefined) {
            totalSearchesLeft += data.total_searches_left;
          }
        } catch (e) {
          hasError = true;
        }
      }

      if (totalSearchesLeft > 0 || !hasError) {
        return new Response(JSON.stringify({ total_searches_left: totalSearchesLeft }), { headers: { "Content-Type": "application/json" } });
      } else {
        return new Response(JSON.stringify({ error: "Lỗi lấy thông tin API" }), { status: 500 });
      }
    }

    // 9. ĐIỀU HƯỚNG
    if (url.pathname === "/admin.html" || url.pathname === "/login.html") return new Response("404", { status: 404 });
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
