require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const crypto = require("crypto");
const OpenAI = require("openai");
const path = require("path");
const fs = require("fs");

const app = express();
app.set("trust proxy", 1);
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, "little-wins.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS otps (
 email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, name TEXT, password_hash TEXT
);
CREATE TABLE IF NOT EXISTS expenses (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount REAL NOT NULL, category TEXT NOT NULL, note TEXT DEFAULT '', spent_on TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS budgets (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 category TEXT NOT NULL, amount REAL NOT NULL, month TEXT NOT NULL,
 UNIQUE(user_id, category, month)
);
CREATE TABLE IF NOT EXISTS tasks (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, due_date TEXT, priority TEXT DEFAULT 'Normal', done INTEGER DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS goals (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, target REAL NOT NULL, saved REAL NOT NULL DEFAULT 0,
 target_date TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS preferences (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 monthly_income REAL DEFAULT 0, currency TEXT DEFAULT 'INR'
);
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.db", dir: DATA_DIR }),
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false });
const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false });
app.use("/api", apiLimiter);

const transporter = process.env.SMTP_USER && process.env.SMTP_PASS
 ? nodemailer.createTransport({
     host: process.env.SMTP_HOST || "smtp.gmail.com",
     port: Number(process.env.SMTP_PORT || 465),
     secure: String(process.env.SMTP_SECURE || "true") === "true",
     auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
   }) : null;
const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

function requireAuth(req,res,next){ if(!req.session.userId) return res.status(401).json({error:"Please sign in first."}); next(); }
function monthNow(){ return new Date().toISOString().slice(0,7); }
function cleanText(v,max=120){ return String(v ?? "").trim().slice(0,max); }
function validAmount(v){ const n=Number(v); return Number.isFinite(n) && n > 0 && n <= 100000000; }
function userRow(id){ return db.prepare("SELECT id,name,email,verified,created_at FROM users WHERE id=?").get(id); }

app.post("/api/auth/register", authLimiter, async (req,res)=>{
 try{
  const name=cleanText(req.body.name,60), email=cleanText(req.body.email,180).toLowerCase(), password=String(req.body.password||"");
  if(name.length<2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<8) return res.status(400).json({error:"Enter your name, a valid email and a password with at least 8 characters."});
  if(db.prepare("SELECT id FROM users WHERE email=?").get(email)) return res.status(409).json({error:"An account with this email already exists. Try signing in."});
  if(!transporter) return res.status(503).json({error:"Email verification is not configured yet. Add SMTP settings to your .env file."});
  const code=String(crypto.randomInt(100000,1000000));
  const codeHash=await bcrypt.hash(code,10), passwordHash=await bcrypt.hash(password,12);
  db.prepare(`INSERT INTO otps(email,code_hash,expires_at,attempts,name,password_hash)
   VALUES(?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,name=excluded.name,password_hash=excluded.password_hash`)
   .run(email,codeHash,Date.now()+10*60*1000,0,name,passwordHash);
  await transporter.sendMail({from:process.env.MAIL_FROM||process.env.SMTP_USER,to:email,subject:"Your Little Wins verification code",
   text:`Hey ${name}! Your Little Wins verification code is ${code}. It expires in 10 minutes.`,
   html:`<div style="font-family:Arial,sans-serif;padding:28px;background:#f6f4ff"><div style="max-width:480px;margin:auto;background:white;border-radius:20px;padding:30px"><h1 style="color:#6658d3">little wins ✦</h1><p>Hey ${name}, let's get you started.</p><p>Your verification code:</p><div style="font-size:34px;letter-spacing:9px;font-weight:bold;color:#5546c8">${code}</div><p>This code expires in 10 minutes. If you didn't request it, ignore this email.</p></div></div>`});
  res.json({message:"Verification code sent. Check your inbox."});
 }catch(e){ console.error(e); res.status(500).json({error:"Couldn't send the verification email. Check your mail settings and try again."}); }
});
app.post("/api/auth/verify", authLimiter, async (req,res)=>{
 const email=cleanText(req.body.email,180).toLowerCase(), code=cleanText(req.body.code,6);
 const row=db.prepare("SELECT * FROM otps WHERE email=?").get(email);
 if(!row || row.expires_at<Date.now() || row.attempts>=5) return res.status(400).json({error:"That code expired or is no longer valid. Request a new one."});
 const ok=await bcrypt.compare(code,row.code_hash);
 if(!ok){ db.prepare("UPDATE otps SET attempts=attempts+1 WHERE email=?").run(email); return res.status(400).json({error:"That code doesn't match. Try again."}); }
 try{
  const result=db.prepare("INSERT INTO users(name,email,password_hash,verified) VALUES(?,?,?,1)").run(row.name,email,row.password_hash);
  db.prepare("INSERT INTO preferences(user_id) VALUES(?)").run(result.lastInsertRowid);
  db.prepare("DELETE FROM otps WHERE email=?").run(email);
  req.session.userId=Number(result.lastInsertRowid);
  res.json({user:userRow(req.session.userId)});
 }catch(e){ res.status(409).json({error:"An account with this email already exists."}); }
});
app.post("/api/auth/login", authLimiter, async (req,res)=>{
 const email=cleanText(req.body.email,180).toLowerCase(), password=String(req.body.password||"");
 const user=db.prepare("SELECT * FROM users WHERE email=?").get(email);
 if(!user || !user.verified || !(await bcrypt.compare(password,user.password_hash))) return res.status(401).json({error:"Email or password is incorrect."});
 req.session.userId=user.id; res.json({user:userRow(user.id)});
});
app.post("/api/auth/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me",requireAuth,(req,res)=>res.json({user:userRow(req.session.userId)}));

app.get("/api/dashboard",requireAuth,(req,res)=>{
 const uid=req.session.userId, month=monthNow();
 const prefs=db.prepare("SELECT * FROM preferences WHERE user_id=?").get(uid);
 const expenses=db.prepare("SELECT * FROM expenses WHERE user_id=? AND substr(spent_on,1,7)=? ORDER BY spent_on DESC,id DESC").all(uid,month);
 const budgets=db.prepare("SELECT * FROM budgets WHERE user_id=? AND month=? ORDER BY category").all(uid,month);
 const tasks=db.prepare("SELECT * FROM tasks WHERE user_id=? ORDER BY done ASC, due_date IS NULL, due_date LIMIT 8").all(uid);
 const goals=db.prepare("SELECT * FROM goals WHERE user_id=? ORDER BY id DESC").all(uid);
 const spent=expenses.reduce((s,x)=>s+x.amount,0);
 res.json({income:prefs?.monthly_income||0,expenses,budgets,tasks,goals,spent,month});
});
app.put("/api/preferences",requireAuth,(req,res)=>{
 const income=Number(req.body.monthly_income);
 if(!Number.isFinite(income)||income<0||income>100000000) return res.status(400).json({error:"Enter a valid monthly income."});
 db.prepare("UPDATE preferences SET monthly_income=? WHERE user_id=?").run(income,req.session.userId); res.json({ok:true});
});
app.post("/api/expenses",requireAuth,(req,res)=>{
 const {amount,category,note,spent_on}=req.body;
 if(!validAmount(amount)||!cleanText(category,40)||!/^\d{4}-\d{2}-\d{2}$/.test(spent_on||"")) return res.status(400).json({error:"Check the amount, category and date."});
 const info=db.prepare("INSERT INTO expenses(user_id,amount,category,note,spent_on) VALUES(?,?,?,?,?)").run(req.session.userId,Number(amount),cleanText(category,40),cleanText(note,120),spent_on);
 res.json(db.prepare("SELECT * FROM expenses WHERE id=? AND user_id=?").get(info.lastInsertRowid,req.session.userId));
});
app.delete("/api/expenses/:id",requireAuth,(req,res)=>{
 const info=db.prepare("DELETE FROM expenses WHERE id=? AND user_id=?").run(Number(req.params.id),req.session.userId);
 if(!info.changes)return res.status(404).json({error:"Expense not found."}); res.json({ok:true});
});
app.post("/api/budgets",requireAuth,(req,res)=>{
 const category=cleanText(req.body.category,40), amount=Number(req.body.amount), month=cleanText(req.body.month,7)||monthNow();
 if(!category||!validAmount(amount)||!/^\d{4}-\d{2}$/.test(month))return res.status(400).json({error:"Enter a valid category, amount and month."});
 db.prepare(`INSERT INTO budgets(user_id,category,amount,month) VALUES(?,?,?,?)
 ON CONFLICT(user_id,category,month) DO UPDATE SET amount=excluded.amount`).run(req.session.userId,category,amount,month);
 res.json({ok:true});
});
app.delete("/api/budgets/:id",requireAuth,(req,res)=>{db.prepare("DELETE FROM budgets WHERE id=? AND user_id=?").run(Number(req.params.id),req.session.userId);res.json({ok:true});});
app.post("/api/tasks",requireAuth,(req,res)=>{
 const title=cleanText(req.body.title,120), due=cleanText(req.body.due_date,10)||null, priority=["Low","Normal","High"].includes(req.body.priority)?req.body.priority:"Normal";
 if(title.length<2)return res.status(400).json({error:"Give your task a title."});
 const info=db.prepare("INSERT INTO tasks(user_id,title,due_date,priority) VALUES(?,?,?,?)").run(req.session.userId,title,due,priority);
 res.json(db.prepare("SELECT * FROM tasks WHERE id=?").get(info.lastInsertRowid));
});
app.patch("/api/tasks/:id",requireAuth,(req,res)=>{
 const done=req.body.done?1:0, info=db.prepare("UPDATE tasks SET done=? WHERE id=? AND user_id=?").run(done,Number(req.params.id),req.session.userId);
 if(!info.changes)return res.status(404).json({error:"Task not found."});res.json({ok:true});
});
app.delete("/api/tasks/:id",requireAuth,(req,res)=>{db.prepare("DELETE FROM tasks WHERE id=? AND user_id=?").run(Number(req.params.id),req.session.userId);res.json({ok:true});});
app.post("/api/goals",requireAuth,(req,res)=>{
 const title=cleanText(req.body.title,100), target=Number(req.body.target), date=cleanText(req.body.target_date,10)||null;
 if(!title||!validAmount(target))return res.status(400).json({error:"Enter a goal and a valid target."});
 const info=db.prepare("INSERT INTO goals(user_id,title,target,target_date) VALUES(?,?,?,?)").run(req.session.userId,title,target,date);
 res.json(db.prepare("SELECT * FROM goals WHERE id=?").get(info.lastInsertRowid));
});
app.patch("/api/goals/:id",requireAuth,(req,res)=>{
 const saved=Number(req.body.saved);
 if(!Number.isFinite(saved)||saved<0)return res.status(400).json({error:"Enter a valid saved amount."});
 const info=db.prepare("UPDATE goals SET saved=? WHERE id=? AND user_id=?").run(saved,Number(req.params.id),req.session.userId);
 if(!info.changes)return res.status(404).json({error:"Goal not found."});res.json({ok:true});
});
app.delete("/api/goals/:id",requireAuth,(req,res)=>{db.prepare("DELETE FROM goals WHERE id=? AND user_id=?").run(Number(req.params.id),req.session.userId);res.json({ok:true});});

function getUserContext(uid){
 return {
  income:db.prepare("SELECT monthly_income FROM preferences WHERE user_id=?").get(uid)?.monthly_income||0,
  month:monthNow(),
  expenses:db.prepare("SELECT category,ROUND(SUM(amount),2) amount FROM expenses WHERE user_id=? AND substr(spent_on,1,7)=? GROUP BY category").all(uid,monthNow()),
  budgets:db.prepare("SELECT category,amount FROM budgets WHERE user_id=? AND month=?").all(uid,monthNow()),
  tasks:db.prepare("SELECT title,due_date,priority,done FROM tasks WHERE user_id=? ORDER BY done,due_date LIMIT 20").all(uid),
  goals:db.prepare("SELECT title,target,saved,target_date FROM goals WHERE user_id=?").all(uid)
 };
}
const actionTools=[{type:"function",function:{name:"create_expense",description:"Propose recording a new expense. Use only when user explicitly asks to log/add/record an expense.",parameters:{type:"object",properties:{amount:{type:"number"},category:{type:"string",enum:["Food","Transport","Shopping","Bills","Education","Health","Entertainment","Other"]},note:{type:"string"},spent_on:{type:"string",description:"YYYY-MM-DD; use today's date if not specified"}},required:["amount","category","note","spent_on"],additionalProperties:false}}},
 {type:"function",function:{name:"create_task",description:"Propose adding a task/reminder to the user's task list.",parameters:{type:"object",properties:{title:{type:"string"},due_date:{type:"string",description:"YYYY-MM-DD or empty string"},priority:{type:"string",enum:["Low","Normal","High"]}},required:["title","due_date","priority"],additionalProperties:false}}},
 {type:"function",function:{name:"set_budget",description:"Propose setting a monthly category budget.",parameters:{type:"object",properties:{category:{type:"string"},amount:{type:"number"},month:{type:"string",description:"YYYY-MM"}},required:["category","amount","month"],additionalProperties:false}}},
 {type:"function",function:{name:"create_goal",description:"Propose creating a savings goal.",parameters:{type:"object",properties:{title:{type:"string"},target:{type:"number"},target_date:{type:"string",description:"YYYY-MM-DD or empty string"}},required:["title","target"],additionalProperties:false}}}];
app.post("/api/assistant",requireAuth,async(req,res)=>{
 const message=cleanText(req.body.message,1200); if(!message)return res.status(400).json({error:"Write a message first."});
 const uid=req.session.userId, summary=getUserContext(uid); let reply="", proposedAction=null;
 if(openai){
  try{
   const completion=await openai.chat.completions.create({model:process.env.OPENAI_MODEL||"gpt-4o-mini",temperature:0.2,tools:actionTools,tool_choice:"auto",
    messages:[{role:"system",content:`You are Little Wins, a warm, practical personal life operator. Use only the supplied user data for personal facts. Never invent records or balances. If the user explicitly asks to create/log/add a task, expense, budget or savings goal, call the matching tool to PROPOSE it; do not claim it is saved. Ask a short clarification if required fields are missing. Dates are local calendar dates; today is ${today()}. Currency INR. For questions, answer concisely and accurately. User data: ${JSON.stringify(summary)}`},{role:"user",content:message}]});
   const choice=completion.choices[0]?.message;
   if(choice?.tool_calls?.length){const call=choice.tool_calls[0];try{proposedAction={type:call.function.name,payload:JSON.parse(call.function.arguments)};reply="I can do that. Check the details below and confirm before I save anything.";}catch{reply="I understood that you want me to take an action, but I couldn't prepare the details. Could you rephrase it?";}}
   else reply=choice?.content||"I couldn't form a useful answer. Try asking another way.";
  }catch(e){console.error("AI error",e.message);reply="I'm having trouble reaching my intelligence service right now. Your Little Wins data is safe—please try again.";}
 }else{
  const q=message.toLowerCase();
  let m;
  if((m=message.match(/(?:add|log|record)\s+(?:an?\s+)?expense\s+(?:of\s+)?(?:₹|rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)(?:\s+(?:for|on)\s+(.+))?/i))){
   const amount=Number(m[1].replace(/,/g,"")), note=cleanText(m[2]||"Expense",100), cat=/food|lunch|dinner|breakfast|coffee|snack/i.test(note)?"Food":/uber|bus|metro|fuel|petrol|cab|travel/i.test(note)?"Transport":/bill|electricity|recharge/i.test(note)?"Bills":/book|course|college/i.test(note)?"Education":"Other";
   proposedAction={type:"create_expense",payload:{amount,category:cat,note,spent_on:today()}};reply="I prepared this expense. Please check the details and confirm.";
  }else if((m=message.match(/(?:add|create)\s+(?:a\s+)?task\s+(?:to\s+)?(.+)/i))){proposedAction={type:"create_task",payload:{title:cleanText(m[1],120),due_date:"",priority:"Normal"}};reply="I prepared a task for you. Confirm to add it to your list.";}
  else if((m=message.match(/(?:set|create)\s+(?:a\s+)?budget\s+(?:of\s+)?(?:₹|rs\.?\s*)?([\d,]+)\s+(?:for|on)\s+([\w ]+)/i))){proposedAction={type:"set_budget",payload:{amount:Number(m[1].replace(/,/g,"")),category:cleanText(m[2],40),month:month()}};reply="I prepared your monthly budget. Confirm to save it.";}
  else if((m=message.match(/(?:create|add)\s+(?:a\s+)?(?:savings\s+)?goal\s+(?:for\s+)?(.+?)\s+(?:of|for)\s+(?:₹|rs\.?\s*)?([\d,]+)/i))){proposedAction={type:"create_goal",payload:{title:cleanText(m[1],100),target:Number(m[2].replace(/,/g,"")),target_date:""}};reply="I prepared your savings goal. Confirm to create it.";}
  else{
   const total=summary.expenses.reduce((s,x)=>s+x.amount,0), remain=summary.income-total;
   if(/spent|spending|expense|where.*money|biggest/.test(q)){const top=[...summary.expenses].sort((a,b)=>b.amount-a.amount)[0];reply=`You've recorded ₹${total.toLocaleString("en-IN")} in expenses this month.${top?` Your highest recorded category is ${top.category} at ₹${top.amount.toLocaleString("en-IN")}.`:" I don't have any expense entries for this month yet."} ${summary.income?`Your recorded income is ₹${summary.income.toLocaleString("en-IN")}, leaving ₹${remain.toLocaleString("en-IN")} before other commitments.`:"Add your monthly income to get a more complete picture."}`;}
   else if(/budget|afford|balance|left/.test(q))reply=summary.income?`Based on your records, your monthly income is ₹${summary.income.toLocaleString("en-IN")} and recorded spending is ₹${total.toLocaleString("en-IN")}. That leaves ₹${remain.toLocaleString("en-IN")} before unrecorded expenses or commitments.`:"I need your monthly income to calculate this properly. Add it in your dashboard first.";
   else if(/task|today|todo|work/.test(q)){const openTasks=summary.tasks.filter(t=>!t.done);reply=openTasks.length?`You have ${openTasks.length} open task(s): ${openTasks.slice(0,4).map(t=>t.title).join(", ")}.`:"You have no open tasks recorded. A clean slate!";}
   else if(/goal|save/.test(q))reply=summary.goals.length?summary.goals.map(g=>`${g.title}: ₹${g.saved.toLocaleString("en-IN")} of ₹${g.target.toLocaleString("en-IN")} (${Math.min(100,Math.round(g.saved/g.target*100))}%)`).join("\n"):"You haven't created a savings goal yet. Try: create a goal for a new laptop of 50000.";
   else reply="I'm your Little Wins assistant. Ask about your recorded spending, budgets, tasks or savings goals. You can also try: ‘Add an expense of 250 for lunch’ or ‘Create a task to submit my assignment’.";
  }
 }
 res.json({reply,proposedAction,source:openai?"ai":"built-in",note:openai?undefined:"Built-in action mode supports common phrasing. Add an AI API key for more flexible request understanding."});
});
app.post("/api/assistant/execute",requireAuth,(req,res)=>{
 const uid=req.session.userId, {type,payload={}}=req.body||{}; let result;
 try{
  if(type==="create_expense"){
   const amount=Number(payload.amount),category=cleanText(payload.category,40),spent_on=cleanText(payload.spent_on,10);
   if(!validAmount(amount)||!category||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(spent_on))return res.status(400).json({error:"Expense details are invalid."});
   const info=db.prepare("INSERT INTO expenses(user_id,amount,category,note,spent_on) VALUES(?,?,?,?,?)").run(uid,amount,category,cleanText(payload.note,120),spent_on);result={id:info.lastInsertRowid,summary:`Expense of ₹${amount} for ${category} saved.`};
  }else if(type==="create_task"){
   const title=cleanText(payload.title,120),due=cleanText(payload.due_date,10)||null,priority=["Low","Normal","High"].includes(payload.priority)?payload.priority:"Normal";
   if(title.length<2)return res.status(400).json({error:"Task title is invalid."});if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))return res.status(400).json({error:"Task date is invalid."});
   const info=db.prepare("INSERT INTO tasks(user_id,title,due_date,priority) VALUES(?,?,?,?)").run(uid,title,due,priority);result={id:info.lastInsertRowid,summary:`Task “${title}” added to your list.`};
  }else if(type==="set_budget"){
   const category=cleanText(payload.category,40),amount=Number(payload.amount),m=cleanText(payload.month,7)||monthNow();if(!category||!validAmount(amount)||!/^[0-9]{4}-[0-9]{2}$/.test(m))return res.status(400).json({error:"Budget details are invalid."});
   db.prepare(`INSERT INTO budgets(user_id,category,amount,month) VALUES(?,?,?,?) ON CONFLICT(user_id,category,month) DO UPDATE SET amount=excluded.amount`).run(uid,category,amount,m);result={summary:`${category} budget set to ₹${amount} for ${m}.`};
  }else if(type==="create_goal"){
   const title=cleanText(payload.title,100),target=Number(payload.target),date=cleanText(payload.target_date,10)||null;if(!title||!validAmount(target))return res.status(400).json({error:"Goal details are invalid."});if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return res.status(400).json({error:"Goal date is invalid."});
   const info=db.prepare("INSERT INTO goals(user_id,title,target,target_date) VALUES(?,?,?,?)").run(uid,title,target,date);result={id:info.lastInsertRowid,summary:`Savings goal “${title}” created with a target of ₹${target}.`};
  }else return res.status(400).json({error:"That action is not supported."});
  res.json({ok:true,...result});
 }catch(e){console.error("Action execution failed",e);res.status(500).json({error:"Couldn't save that action. Please try again."});}
});

function requireAdmin(req,res,next){if(!req.session.admin)return res.status(401).json({error:"Admin sign-in required."});next();}
app.post("/api/admin/login",authLimiter,async(req,res)=>{
 const email=cleanText(req.body.email,180).toLowerCase(),pass=String(req.body.password||"");
 if(!process.env.ADMIN_EMAIL||!process.env.ADMIN_PASSWORD)return res.status(503).json({error:"Set ADMIN_EMAIL and ADMIN_PASSWORD in your .env file first."});
 if(email!==process.env.ADMIN_EMAIL.toLowerCase()||pass!==process.env.ADMIN_PASSWORD)return res.status(401).json({error:"Admin email or password is incorrect."});
 req.session.admin=true;req.session.adminEmail=email;res.json({ok:true,email});
});
app.post("/api/admin/logout",(req,res)=>{req.session.admin=false;delete req.session.adminEmail;res.json({ok:true});});
app.get("/api/admin/overview",requireAdmin,(req,res)=>{
 const users=db.prepare("SELECT id,name,email,verified,created_at FROM users ORDER BY id DESC LIMIT 200").all();
 const monthly=db.prepare("SELECT substr(created_at,1,7) month,COUNT(*) count FROM users GROUP BY substr(created_at,1,7) ORDER BY month DESC LIMIT 6").all().reverse();
 const categories=db.prepare("SELECT category,ROUND(SUM(amount),2) total FROM expenses GROUP BY category ORDER BY total DESC LIMIT 8").all();
 const recent=db.prepare(`SELECT e.id,e.amount,e.category,e.note,e.spent_on,u.name,u.email FROM expenses e JOIN users u ON u.id=e.user_id ORDER BY e.id DESC LIMIT 12`).all();
 res.json({adminEmail:req.session.adminEmail,users,userCount:db.prepare("SELECT COUNT(*) n FROM users").get().n,verifiedCount:db.prepare("SELECT COUNT(*) n FROM users WHERE verified=1").get().n,expenseCount:db.prepare("SELECT COUNT(*) n FROM expenses").get().n,expenseTotal:db.prepare("SELECT COALESCE(SUM(amount),0) n FROM expenses").get().n,taskCount:db.prepare("SELECT COUNT(*) n FROM tasks").get().n,goalCount:db.prepare("SELECT COUNT(*) n FROM goals").get().n,monthly,categories,recent});
});

app.get("/admin",(req,res)=>res.sendFile(path.join(__dirname,"public","admin.html")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`Little Wins is running at http://localhost:${PORT}`));
