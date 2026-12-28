import { createApp } from '../src/app.js'
// Inject a session for isolated route tests. Production always uses the default store and guard.
export default createApp((req,res,next)=>{
  req.session={user:{id:'test-user',email:'tester@example.org'}}
  next()
},(req,res,next)=>next())
