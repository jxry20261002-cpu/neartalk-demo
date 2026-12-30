'use strict'
if(process.argv[2]==='cn-reader'&&process.send)require('./reader.cjs').child()
else require('./server.cjs')
