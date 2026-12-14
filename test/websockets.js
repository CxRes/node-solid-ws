var WebSocket = require('ws')
var assert = require('chai').assert
var http = require('http')
var parallel = require('run-parallel')
var SolidWs = require('../')
var EventEmitter = require('events').EventEmitter
var utils = require('./utils')

describe('Solid-ws', function() {
  var server = http.createServer()
  var port = 8000
  var pubsub = SolidWs(server)

  function check(msgs, uris, done) {
    parallel(msgs.map(function (msg, i) {
      return function(cb) {
        assert.equal(msg.split(' ')[0], 'ack')
        var index = uris.indexOf(msg.split(' ')[1])
        assert.notEqual(index, -1, "URL not found")
        uris.splice(index, 1)
        cb()
      }
    }),
    function() {
      assert.equal(uris.length, 0)
      done()
    })
  }

  before(function(done) {
    server.listen(port, function (err) {
      done(err)
    })
  })
  after(function() {
    server.close()
  })

  describe('sub', function() {
    beforeEach(function(done) {
      client = new WebSocket('http://localhost:' + port)
      client.on('open', done)
    })
    afterEach(function(done) {
      client.close()
      done()
    })
    it('should receive ack in the form `ack $uri`', function(done) {

      var uri = 'http://example.com/myresource'
      client.send('sub ' + uri)
      client.on('message', function (msg) {
        assert.equal(msg, 'ack ' + uri)
        done()
      })
    })
    it('should receive ack for any resource given', function(done) {

      var uris = [
        'http://example.com/hello',
        'http://example.com/hello/hello.ttl',
        'http://example.com/hello/hello/.acl']

      uris.map(function(uri) {
        client.send('sub ' + uri)
      })

      var msgs = []
      client.on('message', function (msg) {
        msgs.push(msg)
        if (msgs.length == uris.length) {
          check(msgs, uris, done)
        }
      })
    })

    it('should receive ack even if has already subscribed', function(done) {

      var uris = [
        'http://example.com/hello',
        'http://example.com/hello',
        'http://example.com/hello/hello.ttl',
        'http://example.com/hello/hello.ttl',
        'http://example.com/hello/hello/.acl',
        'http://example.com/hello/hello/.acl']

      uris.map(function(uri) {
        client.send('sub ' + uri)
      })

      var msgs = []
      client.on('message', function (msg) {
        msgs.push(msg)
        if (msgs.length == uris.length) {
          check(msgs, uris, done)
        }
      })
    })
  })

  describe('pub', function() {
    it('should pub to everyone, independently of the host name', function (done) {
      var urls = [
        'http://example.com/resource.ttl',
        'http://domain.com/resource.ttl',
        '/resource.ttl' ]
      var users = [
        'http://nicola.io/#me',
        'http://timbl.com/#me' ]

      var clients = users.map(function() {
        return new WebSocket('http://localhost:' + port)
      })

      var pubs = []

      utils.connectAll(clients, urls, function() {
        utils.ackAll(clients, function() {
          utils.pubAll(clients, pubs, function() {
            assert.equal(pubs.length, users.length)
            done()
          })
          pubsub.publish('/resource.ttl')
        })
      })
    })

    it('should be received by all the clients subscribed to a resource', function(done) {

      var url = 'http://example.com/resource.ttl'
      var users = [
        'http://nicola.io/#me',
        'http://timbl.com/#me' ]

      var clients = users.map(function() {
        return new WebSocket('http://localhost:' + port)
      })

      var pubs = []

      utils.connectAll(clients, url, function() {
        utils.ackAll(clients, function() {
          utils.pubAll(clients, pubs, function() {
            assert.equal(pubs.length, users.length)
            done()
          })
          pubsub.publish('/resource.ttl')
        })
      })
    })
  })

  describe('app', function () {
    var methods = ['post', 'patch', 'put', 'delete']
    var handlers = {}
    var route = {}
    methods.forEach(function (method) {
      route[method] = function (handler) {
        handlers[method] = handler
        return route
      }
    })
    var app = {
      route: function () {
        return route
      }
    }
    var published
    var appPubsub = SolidWs(http.createServer(), app)
    appPubsub.publish = function (path) {
      published.push(path)
    }

    function request (method, path) {
      published = []
      handlers[method]({ method: method.toUpperCase(), originalUrl: path }, {}, function () {})
      return published
    }

    methods.forEach(function (method) {
      it('should pub a resource and its container after ' + method, function () {
        assert.deepEqual(request(method, '/foo/bar.ttl'), ['/foo/bar.ttl', '/foo/'])
      })
    })
    it('should pub the container of a container', function () {
      assert.deepEqual(request('put', '/foo/bar/'), ['/foo/bar/', '/foo/'])
    })
    it('should pub the root as the container of its children', function () {
      assert.deepEqual(request('put', '/foo/'), ['/foo/', '/'])
      assert.deepEqual(request('put', '/foo.ttl'), ['/foo.ttl', '/'])
    })
    it('should pub the root alone', function () {
      assert.deepEqual(request('patch', '/'), ['/'])
    })
    it('should pub paths without the query', function () {
      assert.deepEqual(request('put', '/foo/bar.ttl?a=b/c'), ['/foo/bar.ttl', '/foo/'])
      assert.deepEqual(request('put', '/foo/?a=b'), ['/foo/', '/'])
      assert.deepEqual(request('patch', '/?a=b'), ['/'])
    })
  })
})
