export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    // ==========================================
    // HÀM ĐỌC COOKIE
    // ==========================================
    const getCookie = (name) => {
      const cookieString = request.headers.get('Cookie');
      if (!cookieString) return null;
      const match = cookieString.match(new RegExp('(^| )' + name + '=([^;]+)'));
      return match ? match[2] : null;
    };

    const isLoggedIn = getCookie('admin_token') === 'logged_in';

    // Danh sách tài khoản
    const ACCOUNTS = {
      "dark": "clone123",
      "huynhhien": "hien123",
      "xuannhi": "nhi123",
      "kimty": "ty123",
      "phuongvy": "vy123",
      "mitchi": "chi123",
      "useradmin274": "user274"
    };

    // ==========================================
    // 1. API ĐĂNG NHẬP
    // ==========================================
    if (url.pathname === '/api/login' && request.method === 'POST') {
      try {
        const body = await request.json();
        const username = body.username ? body.username.toLowerCase() : "";
        const password = body.password;

        if (ACCOUNTS[username] && ACCOUNTS[username] === password) {
          return new Response(JSON.stringify({ success: true }), {
            headers: { 
              'Content-Type': 'application/json',
              'Set-Cookie': 'admin_token=logged_in; Path=/; HttpOnly; SameSite=Strict' 
            }
          });
        }
        return new Response(JSON.stringify({ error: "Sai tài khoản hoặc mật khẩu!" }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400 });
      }
    }

    // ==========================================
    // 2. API CÀO DỮ LIỆU GOOGLE MAPS (KHÔNG CẦN API KEY)
    // ==========================================
    if (url.pathname === '/api/google-maps-data' && request.method === 'GET') {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });

      const mapsUrl = 'https://maps.app.goo.gl/umDgyJ8wbVGEaVPQ6';
      
      try {
        // Dùng Jina AI Proxy để đọc nội dung trang Google Maps
        const proxyUrl = `https://r.jina.ai/${mapsUrl}`;
        const res = await fetch(proxyUrl);
        const text = await res.text();

        // Bắt số sao và số lượng đánh giá
        const ratingMatch = text.match(/([0-9.]+)\s*stars?/i) || text.match(/Rating:\s*([0-9.]+)/i);
        const reviewMatch = text.match(/([0-9,]+)\s*reviews?/i) || text.match(/Reviews:\s*([0-9,]+)/i);

        let rating = 4.3; // Số liệu mặc định dự phòng
        let totalReviews = 127;

        if (ratingMatch) rating = parseFloat(ratingMatch[1]);
        if (reviewMatch) totalReviews = parseInt(reviewMatch[1].replace(/,/g, ''));

        return new Response(JSON.stringify({
          success: true,
          name: "Hồng Trà Ngô Gia H274",
          rating: rating,
          totalReviews: totalReviews
        }), { headers: { 'Content-Type': 'application/json' } });

      } catch (error) {
        return new Response(JSON.stringify({
          success: false,
          name: "Hồng Trà Ngô Gia H274",
          rating: 4.3,
          totalReviews: 127,
          error: "Không thể cào dữ liệu, đang dùng số liệu mặc định."
        }), { headers: { 'Content-Type': 'application/json' } });
      }
    }

    // ==========================================
    // 3. API LẤY & LƯU DATA (D1 Database)
    // ==========================================
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/login' && url.pathname !== '/api/google-maps-data') {
      if (!isLoggedIn) return new Response(JSON.stringify({ error: "Chưa đăng nhập" }), { status: 403, headers: { 'Content-Type': 'application/json' } });

      if (url.pathname === '/api/data' && request.method === 'GET') {
        try {
          const { results } = await env.DB.prepare("SELECT content FROM data WHERE id = 1").all();
          if (results.length === 0) return new Response("{}", { headers: { 'Content-Type': 'application/json' } });
          return new Response(results[0].content, { headers: { 'Content-Type': 'application/json' } });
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

    // ==========================================
    // 4. CHẶN TRUY CẬP FILE HTML TRỰC TIẾP
    // ==========================================
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') {
        return new Response("Không tìm thấy trang (404)", { status: 404 });
    }

    // ==========================================
    // 5. ĐIỀU HƯỚNG TRANG /admin VÀ /dashboard
    // ==========================================
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      if (!isLoggedIn) {
        const res = await env.ASSETS.fetch(new Request(new URL('/login.html', request.url), request));
        const newRes = new Response(res.body, res);
        newRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        return newRes;
      }
      // Nếu đã đăng nhập thì đá sang dashboard
      return Response.redirect(new URL('/dashboard', request.url).toString(), 302);
    }

    if (url.pathname === '/dashboard') {
      if (!isLoggedIn) {
        // Nếu chưa đăng nhập thì đá về admin để login
        return Response.redirect(new URL('/admin', request.url).toString(), 302);
      }
      const res = await env.ASSETS.fetch(new Request(new URL('/admin.html', request.url), request));
      const newRes = new Response(res.body, res);
      newRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      return newRes;
    }

    // ==========================================
    // 6. TRANG CHỦ (ĐÃ FIX LỖI 404)
    // ==========================================
    if (url.pathname === '/' || url.pathname === '') {
        const res = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
        const newRes = new Response(res.body, res);
        newRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        return newRes;
    }

    // ==========================================
    // 7. CÁC FILE TĨNH KHÁC (CSS, JS, ẢNH...)
    // ==========================================
    return env.ASSETS.fetch(request);
  },
};
