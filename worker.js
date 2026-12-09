export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    // ==========================================
    // HÀM PHỤ TRỢ: Đọc Cookie để kiểm tra đăng nhập
    // ==========================================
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
        // Kiểm tra tài khoản/mật khẩu với biến môi trường trên Cloudflare
        if (body.username === env.ADMIN_USER && body.password === env.ADMIN_PASSWORD) {
          return new Response(JSON.stringify({ success: true }), {
            headers: { 
              'Content-Type': 'application/json',
              // Cấp Cookie đăng nhập có hạn 1 ngày (86400 giây)
              'Set-Cookie': 'admin_token=logged_in; Path=/; HttpOnly; Max-Age=86400' 
            }
          });
        }
        return new Response(JSON.stringify({ error: "Sai tài khoản hoặc mật khẩu!" }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Lỗi dữ liệu" }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
    }

    // ==========================================
    // 2. API LẤY & LƯU DATA (Bắt buộc đăng nhập)
    // ==========================================
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/login') {
      // Chặn nếu chưa đăng nhập
      if (!isLoggedIn) {
        return new Response(JSON.stringify({ error: "Chưa đăng nhập Admin!" }), { status: 403, headers: { 'Content-Type': 'application/json' } });
      }

      // API Lấy dữ liệu
      if (url.pathname === '/api/data' && request.method === 'GET') {
        try {
          const { results } = await env.DB.prepare("SELECT content FROM data WHERE id = 1").all();
          if (results.length === 0) return new Response("{}", { headers: { 'Content-Type': 'application/json' } });
          return new Response(results[0].content, { headers: { 'Content-Type': 'application/json' } });
        } catch (e) {
          return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
        }
      }

      // API Lưu dữ liệu (Dành cho code auto của anh gọi vào, hoặc API nội bộ)
      if (url.pathname === '/api/save' && request.method === 'POST') {
        try {
          const newContent = await request.text();
          await env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(newContent).run();
          
          // --- KHU VỰC DÀNH CHO ZALO BOT (Sau này anh mở ra dùng) ---
          // const parsedData = JSON.parse(newContent);
          // if(parsedData.reviews_list && parsedData.reviews_list.length > 0) {
          //    ctx.waitUntil(sendZaloNotification(env, parsedData.reviews_list[0]));
          // }
          
          return new Response(JSON.stringify({ message: "Đã lưu thành công!" }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        } catch (e) {
          return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
        }
      }
    }

    // ==========================================
    // 3. ĐIỀU HƯỚNG TRANG /admin (LOGIN & DASHBOARD)
    // ==========================================
    if (url.pathname === '/admin') {
      // Nếu chưa đăng nhập -> Trả về file login.html
      if (!isLoggedIn) {
        return env.ASSETS.fetch(new Request(new URL('/login.html', request.url), request));
      }
      // Nếu đã đăng nhập -> Trả về file admin.html
      return env.ASSETS.fetch(new Request(new URL('/admin.html', request.url), request));
    }

    // BẢO MẬT: Chặn không cho truy cập trực tiếp vào file HTML
    if (url.pathname === '/admin.html' || url.pathname === '/login.html') {
        return new Response("Không tìm thấy trang (404)", { status: 404 });
    }

    // ==========================================
    // 4. TRANG CHỦ (INDEX.HTML) VÀ CÁC FILE TĨNH KHÁC
    // ==========================================
    return env.ASSETS.fetch(request);
  },
};


// ==========================================
// HÀM GỬI THÔNG BÁO ZALO (Để sẵn đây, bao giờ làm thì bỏ comment)
// ==========================================
/*
async function sendZaloNotification(env, ratingData) {
  const token = env.ZALO_BOT_TOKEN;
  const chatId = env.ZALO_CHAT_ID;
  if (!token || !chatId) return;

  const message = `🔔 CÓ ĐÁNH GIÁ MỚI!\n\n` +
                  `⭐ Số sao: ${ratingData.stars}/5\n` +
                  `👤 Khách hàng: ${ratingData.name || 'Ẩn danh'}\n` +
                  `💬 Nội dung: ${ratingData.comment || 'Không có bình luận'}\n` +
                  `⏰ Thời gian: ${new Date().toLocaleString('vi-VN')}`;

  const url = `https://bot-api.zaloplatforms.com/bot${token}/sendMessage`;

  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message })
    });
  } catch (error) {
    console.error('Lỗi kết nối Zalo:', error);
  }
}
*/
