import {db} from '../src/db'
async function seed(){
 console.log('Stage data and shop stock are generated from IST. Registered drivers:',await db.user.count())
 await db.$disconnect()
}
void seed()
