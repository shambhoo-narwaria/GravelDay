import {db} from '../src/db'
async function seed(){
 console.log('Stage data and shop stock are generated from UTC. Registered drivers:',await db.user.count())
 await db.$disconnect()
}
void seed()
