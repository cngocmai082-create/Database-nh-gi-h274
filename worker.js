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
    // DANH SÁCH TÀI KHOẢN (Lưu thẳng trên Github)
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
    // 1. XỬ LÝ ĐĂNG NHẬP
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
    // 2. API LẤY & LƯU DATA (D1 Database)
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
    // 3. CHẶN TRUY CẬP FILE HTML TRỰC TIẾP
    // ==========================================
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') {
        return new Response("Không tìm thấy trang (404)", { status: 404 });
    }

    // ==========================================
    // 4. ĐIỀU HƯỚNG TRANG /admin (Đã sửa lỗi vòng lặp)
    // ==========================================
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      let targetFile = '/login.html';
      if (isLoggedIn) {
          targetFile = '/admin.html';
      }
      
      // Tạo URL tuyệt đối để fetch file, tránh bị redirect
      const assetUrl = new URL(targetFile, request.url);
      const assetRequest = new Request(assetUrl.toString(), {
          method: 'GET',
          headers: request.headers
      });

      return env.ASSETS.fetch(assetRequest);
    }

    // ==========================================
    // 5. TRANG CHỦ VÀ CÁC FILE TĨNH KHÁC (CSS, JS, ẢNH)
    // ==========================================
    // Nếu truy cập trang chủ, đảm bảo trả về index.html
    if (url.pathname === '/' || url.pathname === '') {
        const indexUrl = new URL('/index.html', request.url);
        return env.ASSETS.fetch(new Request(indexUrl.toString(), request));
    }

    // Các file tĩnh khác (ảnh, css...) trả về bình thường
    return env.ASSETS.fetch(request);
  },
};
