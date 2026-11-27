#!/usr/bin/env node
// 发版脚本：改版本号 -> 提交 -> 打 tag -> 推送，剩下的由 GitHub Actions 自动打包发布。
//   npm run release 0.2.0
//   npm run release 0.2.0 -- --dry-run

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dry = process.argv.includes("--dry-run");
const raw = process.argv.slice(2).find((a) => !a.startsWith("-")) || "";
const ver = raw.replace(/^v/, "");

if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(ver)) {
  console.error("用法：npm run release <版本号> [-- --dry-run]\n例如：npm run release 0.2.0");
  process.exit(1);
}

const run = (cmd) => execSync(cmd, { cwd: root, stdio: "inherit" });
const read = (cmd) => execSync(cmd, { cwd: root, encoding: "utf8" }).trim();
const cmpVer = (a, b) => {
  const pa = a.split("-")[0].split(".").map(Number);
  const pb = b.split("-")[0].split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
};

if (!dry) {
  const dirty = read("git status --porcelain");
  if (dirty) {
    console.error("工作区有未提交的改动，请先提交或清理：\n" + dirty);
    process.exit(1);
  }
  const branch = read("git rev-parse --abbrev-ref HEAD");
  if (!["main", "master"].includes(branch)) {
    console.error(`当前在分支 ${branch}，请切到 main 或 master 再发版`);
    process.exit(1);
  }
}

const tags = read("git tag").split("\n").filter(Boolean);
const tag = `v${ver}`;
if (tags.includes(tag)) {
  console.error(`标签 ${tag} 已经存在`);
  process.exit(1);
}
const prev = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
if (cmpVer(ver, prev) <= 0) {
  console.error(`新版本号 ${ver} 必须高于当前版本 ${prev}，自动更新只认更高的版本号`);
  process.exit(1);
}
if (!dry) {
  try {
    run("git fetch --quiet origin");
    const ahead = read("git rev-list --count HEAD..@{u}");
    if (Number(ahead) > 0) {
      console.error(`远程比本地新 ${ahead} 个提交，请先 git pull`);
      process.exit(1);
    }
  } catch {
    // 尚未配置上游分支时跳过检查
  }
}

const patchJson = (rel, fn) => {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return;
  const obj = JSON.parse(fs.readFileSync(p, "utf8"));
  fn(obj);
  if (!dry) fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
};

patchJson("package.json", (o) => {
  o.version = ver;
});
patchJson("package-lock.json", (o) => {
  o.version = ver;
  if (o.packages?.[""]) o.packages[""].version = ver;
});
patchJson("src-tauri/tauri.conf.json", (o) => {
  o.version = ver;
});

const cargoPath = path.join(root, "src-tauri/Cargo.toml");
const cargo = fs.readFileSync(cargoPath, "utf8").replace(
  /^version = "[^"]*"/m,
  `version = "${ver}"`
);
if (!dry) fs.writeFileSync(cargoPath, cargo);

const lockPath = path.join(root, "src-tauri/Cargo.lock");
if (fs.existsSync(lockPath)) {
  const lock = fs.readFileSync(lockPath, "utf8").replace(
    /(name = "window-snow"\nversion = )"[^"]*"/,
    `$1"${ver}"`
  );
  if (!dry) fs.writeFileSync(lockPath, lock);
}

console.log(`${dry ? "[dry-run] " : ""}版本号 ${prev} -> ${ver}`);
if (dry) process.exit(0);

const toStage = ["package.json", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml"]
  .concat(fs.existsSync(path.join(root, "package-lock.json")) ? ["package-lock.json"] : [])
  .concat(fs.existsSync(lockPath) ? ["src-tauri/Cargo.lock"] : []);

run(`git add ${toStage.join(" ")}`);
run(`git commit -m "release: ${tag}"`);
run(`git tag -a ${tag} -m "Release ${tag}"`);
run("git push");
run(`git push origin ${tag}`);
console.log(`\n已推送 ${tag}，GitHub Actions 打包完成后可前往 Releases 页面确认并发布。`);
