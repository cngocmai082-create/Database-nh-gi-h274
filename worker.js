export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. API LẤY DATA TỪ D1
    if (url.pathname === '/api/data' && request.method === 'GET') {
      try {
        const { results } = await env.DB.prepare("SELECT content FROM data WHERE id = 1").all();
        if (results.length === 0) return new Response(JSON.stringify({ error: "Chưa có data" }), { status: 404, headers: { 'Content-Type': 'application/json' } });
        return new Response(results[0].content, { headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
      }
    }

    // 2. API LƯU DATA VÀO D1
    if (url.pathname === '/api/save' && request.method === 'POST') {
      try {
        const newContent = await request.text();
        await env.DB.prepare("INSERT INTO data (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content").bind(newContent).run();
        return new Response(JSON.stringify({ message: "Đã lưu!" }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
      }
    }

    // 3. GIAO DIỆN TRANG ADMIN (Chỉ hiện khi gõ /admin)
    if (url.pathname === '/admin') {
      const html = `
        <!DOCTYPE html>
        <html lang="vi">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Quản trị D1</title>
            <style>
                body { font-family: Arial; padding: 20px; background: #f4f4f9; }
                .box { max-width: 600px; margin: auto; background: white; padding: 20px; border-radius: 8px; }
                textarea { width: 100%; height: 200px; margin-bottom: 10px; padding: 10px; font-family: monospace; }
                button { padding: 10px; background: #0056b3; color: white; border: none; cursor: pointer; }
            </style>
        </head>
        <body>
            <div class="box">
                <h2>Quản Trị Dữ Liệu</h2>
                <textarea id="data"></textarea><br>
                <button onclick="load()">Tải lại</button>
                <button onclick="save()" style="background: green;">Lưu</button>
                <p id="msg" style="color:blue;"></p>
            </div>
            <script>
                async function load() {
                    const res = await fetch('/api/data');
                    document.getElementById('data').value = await res.text();
                }
                async function save() {
                    await fetch('/api/save', { method: 'POST', body: document.getElementById('data').value });
                    document.getElementById('msg').innerText = "Đã lưu thành công!";
                }
                load();
            </script>
        </body>
        </html>`;
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    // 4. HIỂN THỊ TRANG WEB THẬT CỦA ANH (index.html, css, js...)
    // Nếu không phải các đường dẫn trên, nó sẽ tìm file tĩnh (index.html) để trả về
    try {
      return await env.ASSETS.fetch(request);
    } catch (e) {
      // Nếu lỗi binding ASSETS (dự phòng), báo lỗi rõ ràng
      return new Response("Lỗi tải giao diện. Hãy chắc chắn file wrangler.toml có binding ASSETS.", { status: 500 });
    }
  },
};
