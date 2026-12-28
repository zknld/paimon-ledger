const path = require('node:path')

process.loadEnvFile(path.resolve(__dirname, '..', 'private', 'DEV.ENV'))

const nextBin = path.join(path.dirname(require.resolve('next/package.json')), 'dist', 'bin', 'next')
process.argv = [process.execPath, nextBin, 'dev', ...process.argv.slice(2)]
require(nextBin)
