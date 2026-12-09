export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    // Hàm đọc Cookie
    const getCookie = (name) => {
      const cookieString = request.headers.get('Cookie');
      if (!cookieString) return null;
      const match = cookieString.match(new RegExp('(^| )' + name + '=([^;]+)'));
      return match ? match[2] : null;
    };

    const isLoggedIn = getCookie('admin_token') === 'logged_in';

    // ==========================================
    // 1. XỬ LÝ ĐĂNG NHẬP
    // ==========================================
    if (url.pathname === '/api/login' && request.method === 'POST') {
      try {
        const body = await request.json();
        const ACCOUNTS = {
          "dark": "clone123",
          "huynhhien": "hien123",
          "xuannhi": "nhi123",
          "kimty": "ty123",
          "phuongvy": "vy123",
          "mitchi": "chi123",
          "useradmin274": "user274"
        };

        const username = body.username ? body.username.toLowerCase() : "";
        const password = body.password;

        if (ACCOUNTS[username] && ACCOUNTS[username] === password) {
          return new Response(JSON.stringify({ success: true }), {
            headers: { 
              'Content-Type': 'application/json',
              // Tạo Session Cookie (sẽ mất khi đóng trình duyệt)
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
    // 2. ĐIỀU HƯỚNG TRANG /admin (BẢO VỆ NGHIÊM NGẶT)
    // ==========================================
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      
      let targetFile = '/login.html';
      if (isLoggedIn) {
          targetFile = '/admin.html';
      }
      
      const assetUrl = new URL(targetFile, request.url);
      
      // Lấy nội dung file từ ASSETS
      const response = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
      
      // Tạo một Response mới và ÉP TRÌNH DUYỆT KHÔNG ĐƯỢC LƯU CACHE
      const newResponse = new Response(response.body, response);
      newResponse.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      newResponse.headers.set('Pragma', 'no-cache');
      newResponse.headers.set('Expires', '0');
      
      return newResponse;
    }

    // ==========================================
    // 3. CHẶN TRUY CẬP FILE HTML TRỰC TIẾP
    // ==========================================
    // Nếu ai đó cố tình gõ .../admin.html, hệ thống sẽ báo lỗi 404
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') {
        return new Response("Không tìm thấy trang (404)", { status: 404 });
    }

    // ==========================================
    // 4. API LẤY & LƯU DATA
    // ==========================================
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/login') {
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
    // 5. TRANG CHỦ
    // ==========================================
    if (url.pathname === '/' || url.pathname === '') {
        return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }

    return env.ASSETS.fetch(request);
  },
};
