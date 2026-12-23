'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const http = require('node:http')
const path = require('node:path')
const { chromium } = require('playwright')

const assets = path.resolve(__dirname, '../app/assets')
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' }

async function run() {
  const server = http.createServer(async (req, res) => {
    const name = path.basename(new URL(req.url, 'http://127.0.0.1').pathname)
    const type = types[path.extname(name)]
    if (!type) { res.writeHead(404).end(); return }
    try {
      const body = await fs.readFile(path.join(assets, name))
      res.writeHead(200, { 'Content-Type': type }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const screenshots = process.argv[2]
  let browser
  try {
    if (screenshots) await fs.mkdir(screenshots, { recursive: true })
    browser = await chromium.launch({
      executablePath: process.env.NEARTALK_CHROMIUM || '/usr/bin/chromium',
      headless: true,
      args: ['--no-sandbox']
    })
    const page = await browser.newPage({ viewport: { width: 393, height: 790 }, isMobile: true, hasTouch: true })
    const screenshot = async name => {
      if (!screenshots) return
      await page.locator('#toast').waitFor({ state: 'hidden' })
      await page.screenshot({ path: path.join(screenshots, name + '.png') })
    }
    let tileRequests = 0
    let tilesSucceed = false
    let releaseTiles
    const slowTiles = new Promise(resolve => { releaseTiles = resolve })
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === origin) return route.continue()
      if (url.hostname === 'tile.openstreetmap.org') {
        tileRequests++
        await slowTiles
        if (tilesSucceed) return route.fulfill({
          path: path.resolve(__dirname, '../server/fixture.jpg'),
          contentType: 'image/jpeg'
        })
      }
      return route.abort()
    })
    await page.goto(origin + '/index.html')
    await page.evaluate(() => {
      const ts = new Date(2026, 8, 24, 11, 48).getTime()
      const peers = [
        { id: 2, name: '林晓', face: '🌿', gender: '', online: true, range: 2, area: [39.91, 116.40], unread: 2,
          pinnedAt: ts, recent: { id: 3, kind: 'text', body: '那就周末见！', ts } },
        { id: 3, name: '许宁', face: '🌙', gender: '', online: false, range: 3, area: [39.89, 116.43], unread: 0,
          recent: { id: 2, kind: 'text', body: '谢谢分享，已经收藏了。', ts } },
        { id: 4, name: '乔安', face: '🍊', gender: '', unread: 0,
          recent: { id: 1, kind: 'text', body: '下次一起去看展。', ts } },
        { id: 5, name: '周澄', face: '☕', gender: '', unread: 0 }
      ]
      const state = {
        version: 12, radius: 20, me: { id: 1, name: '陈遥', face: '🌼', gender: '', bio: '喜欢散步和看展。', visible: true },
        peers, cell: [39.9, 116.41], ownedBlocks: [], messages: [], latestIncoming: 0,
        quota: { left: 2510, vip: false }, nicknameSupport: true,
        reviewSupport: true, socialSupport: true, conversationMenuSupport: true, voiceSupport: true
      }
      const posts = [
        { id: 2, author: peers[0], ts, body: '周末去看了一个小展。出口处有一本留言簿，翻了很久才舍得走。', likes: 12, comments: 3 },
        { id: 1, author: peers[1], ts, body: '雨后散步，第一次发现楼下那条小路能一直走到河边。', likes: 8, comments: 1 }
      ]
      rpc = async op => {
        if (op === 'feed') return { feed: true, items: posts }
        return state
      }
      window.NativeNotice = { displayed: () => true }
      window.Geo = { allowed: () => false, cancel: () => {} }
      render(state)
      const thread = chatState(2)
      thread.loaded = true
      thread.items.set(1, { id: 1, mine: false, kind: 'text', body: '周末还去看展吗？', ts })
      thread.items.set(2, { id: 2, mine: true, kind: 'text', body: '去呀。我们十点在展馆门口见？', ts: ts + 60000 })
      thread.items.set(4, { id: 4, mine: true, kind: 'voice', ts: ts + 180000 })
      thread.items.set(3, { id: 3, mine: false, kind: 'text', body: '那就周末见！', ts: ts + 120000 })
    })
    const tab = name => page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name })
    const nearbyList = page.locator('#people')
    const map = page.locator('.mapwrap')
    const peopleBounds = await nearbyList.boundingBox()
    assert(peopleBounds.y + peopleBounds.height <= (await map.boundingBox()).y)
    assert.equal(await nearbyList.locator('.row').count(), 2)
    await page.getByText('地图加载中…', { exact: true }).waitFor()
    assert(await nearbyList.getByRole('button', { name: '聊天' }).first().isEnabled())
    await page.getByRole('combobox', { name: '筛选在线状态' }).selectOption('online')
    assert.equal(await nearbyList.locator('.row').count(), 1)
    await page.getByRole('combobox', { name: '筛选在线状态' }).selectOption('all')
    assert.equal(await nearbyList.locator('.row').count(), 2)
    assert(await page.getByRole('button', { name: '重试地图' }).isHidden())
    releaseTiles()
    await page.getByRole('button', { name: '重试地图' }).waitFor()
    assert.equal(await page.locator('.nearFace').count(), 2)
    assert.equal(await page.locator('.nearFace .pin.off').count(), 1)
    const initialRequests = tileRequests
    await screenshot('nearby')
    tilesSucceed = true
    await page.getByRole('button', { name: '重试地图' }).click()
    await page.locator('#mapStatus').waitFor({ state: 'hidden' })
    assert(tileRequests > initialRequests)
    await page.getByRole('button', { name: '停止展示' }).click()
    assert(await page.locator('#mapStatus').isHidden())
    assert.equal(await page.locator('.nearFace').count(), 0)

    await tab('发现').click()
    await page.locator('#postFeed .social-post').first().waitFor()
    await screenshot('discover')
    await tab('消息').click()
    await screenshot('messages')
    const search = page.getByRole('searchbox')
    await search.fill('周澄')
    await page.getByText('没有匹配的结果').waitFor()
    await page.getByRole('button', { name: '联系人', exact: true }).click()
    assert.equal(await page.locator('.conversation-row').count(), 1)
    assert.match(await page.locator('.conversation-row').innerText(), /周澄/)
    await search.clear()
    await page.getByRole('button', { name: '会话', exact: true }).click()
    assert.match(await page.locator('.conversation-row').first().innerText(), /置顶/)

    await page.getByRole('button', { name: '后台提醒' }).click()
    assert(await page.locator('#notificationCard').evaluate(el => el.open))
    await page.locator('#notificationCard summary').click()
    await page.getByText('个人资料', { exact: true }).click()
    await page.locator('#editNickname').click()
    await page.locator('#nicknameInput').waitFor()
    await page.locator('#nicknameCancel').click()
    await page.getByText('个人资料', { exact: true }).click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await screenshot('profile')
    await tab('消息').click()
    await page.locator('.conversation-row .info').first().click()
    await page.locator('#thread .bubble').first().waitFor()
    await screenshot('chat')
    assert(await page.locator('.nav').isHidden())

    for (const [width, height] of [[320, 570], [360, 650], [393, 400], [430, 790]]) {
      await page.setViewportSize({ width, height })
      const compose = await page.locator('#compose').boundingBox()
      assert(compose.x >= 0 && compose.x + compose.width <= width && compose.y + compose.height <= height)
      await page.locator('#backChats').click()
      for (const name of ['附近', '发现', '消息', '我的']) {
        await tab(name).click()
        assert.equal(await tab(name).getAttribute('aria-current'), 'page')
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        const nav = await page.locator('.nav').boundingBox()
        assert(nav.y >= 0 && nav.y + nav.height <= height)
      }
      await tab('消息').click()
      await page.locator('.conversation-row .info').first().click()
    }
    console.log('PASS: usable nearby list during slow tiles, map retry and presence, feed, local search, pinned conversation, settings, tabs and chat at four viewports')
  } finally {
    await browser?.close()
    await new Promise(resolve => server.close(resolve))
  }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
