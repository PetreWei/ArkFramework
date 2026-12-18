// Only run committed tests against a disposable host and an isolated runtime root.
const {chromium} = require("playwright")
const fs = require("node:fs")
const path = require("node:path")
const {spawn} = require("node:child_process")
const {once} = require("node:events")
const readline = require("node:readline")

async function run() {
  const [exe, data, name] = process.argv.slice(2)
  if (!["connection", "retry", "settings", "capacity", "tactics", "inspection", "field"].includes(name)) throw Error("Unknown fixture")
  const root = fs.mkdtempSync(path.join(process.cwd(), "browser-test-"))
  const link = path.join(root, "data")
  fs.mkdirSync(path.join(root, "config"))
  fs.mkdirSync(path.join(root, "plugins"))
  fs.writeFileSync(path.join(root, "config/workspace.ini"), "[ui]\nlocale=en\n")
  fs.writeFileSync(path.join(root, "plugins/ArkOperation.dll"), "")
  fs.symlinkSync(path.resolve(data), link, "junction")
  const host = spawn(exe, [root, "fixture"], {windowsHide:true})
  let browser
  try {
    const lines = readline.createInterface({input:host.stdout})
    const [url] = await once(lines, "line", {signal:AbortSignal.timeout(30000)})
    if (new URL(url).hostname !== "127.0.0.1") throw Error("Expected loopback")
    browser = await chromium.launch({executablePath:process.env.ARK_CHROMIUM || undefined})
    const page = await browser.newPage()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on("pageerror", e => errors.push(e.message))
    await page.goto(url)
    await page.waitForSelector("#quest")
    const source = fs.readFileSync(path.join(__dirname, "web_" + name + ".browser.js"), "utf8")
    console.log(await eval(source)(page))
    if (errors.length) throw Error(errors.join("\n"))
  } finally {
    await browser?.close()
    if (host.exitCode === null && host.signalCode === null) {
      const exited = once(host, "exit")
      host.kill()
      await exited
    }
    fs.unlinkSync(link)
    fs.rmSync(root, {recursive:true})
  }
}
run().catch(e => {console.error(e); process.exitCode = 1})
