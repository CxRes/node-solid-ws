var debug = require('debug')('ldnode:ws-app')
var SolidWs = require('./lib/server')

module.exports = function attachToServer (server, app, opts) {
  var solidWs = new SolidWs(server, opts)

  function publish (req, res, next) {
    debug('pub ' + req.originalUrl + ' after ' + req.method.toLowerCase())
    var url = new URL('http://zyx' + req.originalUrl)
    var path = url.pathname
    solidWs.publish(path)
    if (path !== '/') {
      solidWs.publish(new URL(path.endsWith('/') ? '..' : '.', url).pathname)
    }
    next()
  }

  if (app) {
    app.route('/*')
      .post(publish)
      .patch(publish)
      .put(publish)
      .delete(publish)
  }

  return solidWs
}
