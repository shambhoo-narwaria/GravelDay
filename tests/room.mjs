import {start} from './browser.mjs'
import assert from 'node:assert/strict'
const {p,browser,end,errors}=await start()
try{
 const member=await browser.newPage({viewport:{width:660,height:460}})
 member.on('pageerror',e=>errors.push(e.message))
 member.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
 await p.getByText('Friends',{exact:true}).click()
 await p.getByText('Host a race').click()
 const heading=p.locator('header h2')
 await p.getByText('Copy invite').waitFor()
 const code=(await heading.innerText()).split(' ').at(-1)
 assert.match(code,/^[A-Z0-9]{6}$/)
 await member.goto(new URL('/?room='+code,p.url()).href)
 await p.getByText(/FRIEND$/).waitFor()
 await p.getByText('Start race').click()
 for(const page of [member,p]){
 await page.waitForFunction(()=>game.mode==='race'&&game.sim.tick>10)
 await page.keyboard.down('w')
 }
 await p.waitForFunction(()=>game.sim.car.forwardSpeedKmh>15)
 await member.waitForFunction(()=>game.sim.car.forwardSpeedKmh>15)
 assert(await member.locator('.position').isVisible())
 for(const page of [member,p])await page.locator('.position').click()
 console.log('Invite link, simultaneous countdown, racing and leaving passed')
 await end()
} finally {await browser.close()}
