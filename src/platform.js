import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const launch = promisify(execFile)

async function runJxa(script, argument) {
  const { stdout } = await launch('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, argument], { timeout: 60000 })
  return stdout.trim()
}

/**
 * Platform file operations used after gallery validation. Only macOS exposes
 * Trash/reveal in this beta. The studio stages a validated item directory and
 * passes that directory to the system Trash API, so no Trash result path is
 * needed for rollback.
 */
export function platformFiles(platform = process.platform) {
  const supported = platform === 'darwin'
  const capabilities = { trash: supported, reveal: supported }
  return {
    capabilities,
    async trashOne(path) {
      if (!capabilities.trash) throw new Error('platform')
      const script = `ObjC.import('Foundation');function run(args){
        const path=args[0];
        const error=Ref();
        if(!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(path),null,error))throw Error('trash failed');
        return 'ok';
      }`
      await runJxa(script, path)
      return path
    },
    async reveal(path) {
      if (!capabilities.reveal) throw new Error('platform')
      await launch('/usr/bin/open', ['-R', path], { timeout: 15000 })
    }
  }
}
