export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    const getCookie = (name) => {
      const cookieString = request.headers.get('Cookie');
      if (!cookieString) return null;
      const match = cookieString.match(new RegExp('(^| )' + name + '=([^;]+)'));
      return match ? match[2] : null;
    };

    const isLoggedIn = getCookie('admin_token') === 'logged_in';
    const ACCOUNTS = { "dark": "clone123", "huynhhien": "hien123", "xuannhi": "nhi123", "kimty": "ty123", "phuongvy": "vy123", "mitchi": "chi123", "useradmin274": "user274" };

    // 1. ĐĂNG NHẬP
    if (url.pathname === '/api/login' && request.method === 'POST') {
      try {
        const body = await request.json();
        const username = body.username ? body.username.toLowerCase() : "";
        if (ACCOUNTS[username] && ACCOUNTS[username] === body.password) {
          return new Response(JSON.stringify({ success: true }), {
            headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'admin_token=logged_in; Path=/; HttpOnly; SameSite=Strict' }
          });
        }
        return new Response(JSON.stringify({ error: "Sai tài khoản!" }), { status: 401 });
      } catch (e) { return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400 }); }
    }

    // 2. API LẤY DỮ LIỆU GOOGLE MAPS QUA LINK RÚT GỌN
    if (url.pathname === '/api/google-maps-data' && request.method === 'GET') {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });

      const apiKey = env.SERPAPI_KEY;
      if (!apiKey) return new Response(JSON.stringify({ error: "Chưa cấu hình SERPAPI_KEY" }), { status: 500 });

      const shortLink = 'https://maps.app.goo.gl/umDgyJ8wbVGEaVPQ6';

      try {
        // Bước 1: Mở link rút gọn để lấy URL đầy đủ và trích xuất place_id
        const expandRes = await fetch(shortLink, { redirect: 'manual' });
        const fullUrl = expandRes.headers.get('location');
        if (!fullUrl) throw new Error("Không thể mở link rút gọn");

        // Tìm place_id trong URL đầy đủ (thường có dạng /place/.../data=...!4m...!3m...!1s0x...:0x... hoặc /place/.../data=...!4m...!3m...!1s...)
        let placeId = null;
        const placeIdMatch = fullUrl.match(/!1s([a-zA-Z0-9_-]+)/) || fullUrl.match(/place_id:([a-zA-Z0-9_-]+)/);
        if (placeIdMatch) {
          placeId = placeIdMatch[1];
        }

        // Nếu không tìm thấy place_id trong URL, thử lấy từ tham số "cid" hoặc "query"
        if (!placeId) {
          const cidMatch = fullUrl.match(/cid=(\d+)/);
          if (cidMatch) {
            // SerpApi cũng hỗ trợ data_cid, nhưng cần chuyển đổi; tạm thời báo lỗi để tránh phức tạp
            throw new Error("Không trích xuất được place_id từ link (chỉ có CID)");
          }
          throw new Error("Không tìm thấy place_id trong link Google Maps");
        }

        // Bước 2: Gọi SerpApi với place_id
        const serpUrl = `https://serpapi.com/search.json?engine=google_maps&place_id=${placeId}&api_key=${apiKey}`;
        const serpRes = await fetch(serpUrl);
        const data = await serpRes.json();

        // SerpApi trả về object trực tiếp (không phải mảng local_results) khi dùng place_id
        if (!data.place_results) {
          throw new Error("Không lấy được dữ liệu địa điểm từ SerpApi");
        }

        const place = data.place_results;
        
        let reviewsList = [];
        if (place.user_reviews) {
          reviewsList = place.user_reviews.map(r => ({
            name: r.user?.name || "Ẩn danh",
            stars: r.rating || 0,
            time: r.date || "Gần đây",
            content: r.snippet || "Không có nội dung"
          }));
        }

        return new Response(JSON.stringify({
          success: true,
          name: place.title,
          rating: place.rating || 0,
          totalReviews: place.reviews || 0,
          reviewsList: reviewsList
        }), { headers: { 'Content-Type': 'application/json' } });

      } catch (error) {
        return new Response(JSON.stringify({ success: false, error: error.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
      }
    }

    // 3. API D1 (giữ nguyên)
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/login' && url.pathname !== '/api/google-maps-data') {
      if (!isLoggedIn) return new Response(JSON.stringify({ error: "Chưa đăng nhập" }), { status: 403 });
      if (url.pathname === '/api/data' && request.method === 'GET') {
        try {
          const { results } = await env.DB.prepare("SELECT content FROM data WHERE id = 1").all();
          if (results.length === 0) return new Response("{}");
          return new Response(results[0].content);
        } catch (e) { return new Response(e.message, { status: 500 }); }
      }
      if (url.pathname === '/api/save' && request.method === 'POST') {
        try {
          const newContent = await request.text();
          await env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(newContent).run();
          return new Response("Đã lưu!", { status: 200 });
        } catch (e) { return new Response(e.message, { status: 500 }); }
      }
    }

    // 4. ĐIỀU HƯỚNG (giữ nguyên)
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') return new Response("404", { status: 404 });
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      if (!isLoggedIn) return env.ASSETS.fetch(new Request(new URL('/login.html', request.url), request));
      return Response.redirect(new URL('/dashboard', request.url).toString(), 302);
    }
    if (url.pathname === '/dashboard') {
      if (!isLoggedIn) return Response.redirect(new URL('/admin', request.url).toString(), 302);
      return env.ASSETS.fetch(new Request(new URL('/admin.html', request.url), request));
    }
    if (url.pathname === '/' || url.pathname === '') {
        return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }
    return env.ASSETS.fetch(request);
  },
};
