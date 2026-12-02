require("dotenv").config();
const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    waitForConnections: true,
    connectionLimit: 10
});

app.get("/api/products", async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT p.product_id, p.product_name, p.price, p.stock_qty, 
                   c.category_name, s.store_name 
            FROM Products p
            JOIN Categories c ON p.category_id = c.category_id
            JOIN Sellers s ON p.seller_id = s.seller_id
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post("/api/cart", async (req, res) => {
    const { user_id, product_id, quantity } = req.body;
    try {
        await pool.query(
            `INSERT INTO Cart (user_id, product_id, quantity) 
             VALUES (?, ?, ?) 
             ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`,
            [user_id, product_id, quantity]
        );
        res.json({ message: "Item added to cart successfully!" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post("/api/checkout", async (req, res) => {
    const { user_id, discount, payment_method, txn_ref } = req.body;
    try {
        await pool.query("CALL sp_checkout_cart(?, ?, ?, ?)", [
            user_id,
            discount || 0,
            payment_method,
            txn_ref
        ]);
        const [[last]] = await pool.query("SELECT MAX(order_id) AS id FROM Orders WHERE user_id = ?", [user_id]); res.json({ message: "Order #" + last.id + " placed & stock deducted!", order_id: last.id });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

app.put("/api/orders/:id/cancel", async (req, res) => {
    try {
        const [result] = await pool.query(
            "UPDATE Orders SET order_status = 'Cancelled' WHERE order_id = ?",
            [req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ error: "Order not found" });
        res.json({ message: "Order cancelled, stock restored & payment refunded!" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get("/api/reports/sellers", async (req, res) => {
    try {
        const [rows] = await pool.query("CALL sp_seller_sales_report()");
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const PORT = process.env.PORT || 5001;
app.listen(PORT, () => {
    console.log("Server running on port " + PORT);
});
