export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    // Hàm đọc Cookie để kiểm tra trạng thái đăng nhập
    const getCookie = (name) => {
      const cookieString = request.headers.get('Cookie');
      if (!cookieString) return null;
      const match = cookieString.match(new RegExp('(^| )' + name + '=([^;]+)'));
      return match ? match[2] : null;
    };

    const isLoggedIn = getCookie('admin_token') === 'logged_in';

    // ==========================================
    // DANH SÁCH TÀI KHOẢN (Lưu cứng trên Github)
    // ==========================================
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
              'Set-Cookie': 'admin_token=logged_in; Path=/; HttpOnly; Max-Age=86400' 
            }
          });
        }
        return new Response(JSON.stringify({ error: "Sai tài khoản hoặc mật khẩu!" }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400 });
      }
    }

    // ==========================================
    // 2. API LẤY & LƯU DATA (Yêu cầu đăng nhập)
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
    // 3. CHẶN TRUY CẬP FILE HTML TRỰC TIẾP (Bảo mật)
    // ==========================================
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') {
        return new Response("Không tìm thấy trang (404)", { status: 404 });
    }

    // ==========================================
    // 4. ĐIỀU HƯỚNG TRANG /admin (BẮT BUỘC LOGIN)
    // ==========================================
    // Kiểm tra cả trường hợp có dấu / ở cuối (/admin và /admin/)
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      
      // Nếu CHƯA đăng nhập -> Bắt buộc trả về file login.html
      if (!isLoggedIn) {
        // Tạo URL nội bộ để fetch file, tránh vòng lặp redirect
        const loginUrl = new URL('/login.html', request.url);
        return env.ASSETS.fetch(new Request(loginUrl.toString(), request));
      }
      
      // Nếu ĐÃ đăng nhập -> Trả về file admin.html
      const adminUrl = new URL('/admin.html', request.url);
      return env.ASSETS.fetch(new Request(adminUrl.toString(), request));
    }

    // ==========================================
    // 5. TRANG CHỦ VÀ CÁC FILE TĨNH KHÁC
    // ==========================================
    // Đảm bảo trang chủ luôn trả về index.html
    if (url.pathname === '/' || url.pathname === '') {
        const indexUrl = new URL('/index.html', request.url);
        return env.ASSETS.fetch(new Request(indexUrl.toString(), request));
    }

    // Trả về các file tĩnh khác (css, js, ảnh...)
    return env.ASSETS.fetch(request);
  },
};
