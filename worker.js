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
    // 1. API ĐĂNG NHẬP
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
              // Tạo Cookie không có thời hạn (tắt trình duyệt là mất)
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
    // 2. XỬ LÝ ĐƯỜNG DẪN /admin (LUÔN HIỆN LOGIN)
    // ==========================================
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      // Luôn trả về file login.html, xóa mọi cookie cũ (nếu có) để ép đăng nhập lại
      const loginUrl = new URL('/login.html', request.url);
      const response = await env.ASSETS.fetch(new Request(loginUrl.toString(), request));
      
      const newResponse = new Response(response.body, response);
      newResponse.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      // Xóa cookie cũ để đảm bảo không bị auto-login
      newResponse.headers.append('Set-Cookie', 'admin_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;'); 
      
      return newResponse;
    }

    // ==========================================
    // 3. XỬ LÝ ĐƯỜNG DẪN /dashboard (TRANG QUẢN TRỊ THẬT)
    // ==========================================
    if (url.pathname === '/dashboard') {
      // Nếu chưa đăng nhập -> Đá về trang login
      if (!isLoggedIn) {
        return Response.redirect(new URL('/admin', request.url).toString(), 302);
      }
      
      // Nếu đã đăng nhập -> Hiển thị trang admin.html
      const adminUrl = new URL('/admin.html', request.url);
      const response = await env.ASSETS.fetch(new Request(adminUrl.toString(), request));
      
      const newResponse = new Response(response.body, response);
      newResponse.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      
      return newResponse;
    }

    // ==========================================
    // 4. CHẶN FILE HTML TRỰC TIẾP
    // ==========================================
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') {
        return new Response("Không tìm thấy trang (404)", { status: 404 });
    }

    // ==========================================
    // 5. API LẤY & LƯU DATA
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
    // 6. TRANG CHỦ
    // ==========================================
    if (url.pathname === '/' || url.pathname === '') {
        return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }

    return env.ASSETS.fetch(request);
  },
};
