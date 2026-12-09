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

    // 2. API LẤY DỮ LIỆU QUA SERPAPI (Đã nhúng Key)
    if (url.pathname === '/api/google-maps-data' && request.method === 'GET') {
      if (!isLoggedIn) return new Response("Chưa đăng nhập", { status: 403 });

      // ĐÃ NHÚNG API KEY CỦA ANH VÀO ĐÂY
      const apiKey = "27781832fd9609625a1e9db6a8b7a0f5a2449172d7c59ee11983ab9a482cfe97";
      
      try {
        const query = "Hồng Trà Ngô Gia H274"; 
        const serpUrl = `https://serpapi.com/search.json?engine=google_maps&q=${encodeURIComponent(query)}&api_key=${apiKey}`;
        
        const res = await fetch(serpUrl);
        const data = await res.json();

        if (!data.local_results || data.local_results.length === 0) {
          throw new Error("Không tìm thấy quán trên Google Maps (Thử đổi tên quán chính xác hơn)");
        }

        const place = data.local_results[0];
        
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

    // 3. API D1 (Lưu data nếu cần)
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

    // 4. ĐIỀU HƯỚNG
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
