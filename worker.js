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
    // 1. XỬ LÝ ĐĂNG NHẬP (Tự động nhận diện hàng loạt tài khoản)
    // ==========================================
    if (url.pathname === '/api/login' && request.method === 'POST') {
      try {
        const body = await request.json();
        const username = body.username;
        const password = body.password;

        // Chuyển tên đăng nhập về chữ thường (để khớp với tên biến trên Cloudflare)
        const usernameKey = username.toLowerCase();

        // Kiểm tra xem có biến môi trường nào tên giống username không
        // (Phải kiểm tra typeof là string để tránh bị lỗi nếu user nhập "DB" hay "ASSETS")
        if (env[usernameKey] && typeof env[usernameKey] === 'string' && env[usernameKey] === password) {
          
          // Tạo cookie lưu tên user (để sau này biết ai đang đăng nhập)
          // Dùng encodeURIComponent để tránh lỗi ký tự đặc biệt
          const cookieValue = encodeURIComponent(usernameKey); 

          return new Response(JSON.stringify({ success: true }), {
            headers: { 
              'Content-Type': 'application/json',
              'Set-Cookie': `admin_token=logged_in; Path=/; HttpOnly; Max-Age=86400`
            }
          });
        }
        
        return new Response(JSON.stringify({ error: "Sai tài khoản hoặc mật khẩu!" }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400 });
      }
    }

    // ==========================================
    // 2. API LẤY & LƯU DATA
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
    // 4. ĐIỀU HƯỚNG TRANG /admin
    // ==========================================
    if (url.pathname === '/admin' || url.pathname === '/admin/') {
      if (!isLoggedIn) {
        return env.ASSETS.fetch(new Request(new URL('/login.html', request.url), request));
      }
      return env.ASSETS.fetch(new Request(new URL('/admin.html', request.url), request));
    }

    // ==========================================
    // 5. TRANG CHỦ
    // ==========================================
    return env.ASSETS.fetch(request);
  },
};
