// Serves the screen: one page and one web socket on the same port. There is one door for this computer
// and one for other devices (app/src/engine/remote.js). Only a request for an address we know gets an answer.
#pragma once

#include <QPointer>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTimer>
#include <QWebSocket>
#include <QWebSocketCorsAuthenticator>
#include <QWebSocketServer>
#include <functional>
#include <memory>

class Door : public QObject
{
public:
    std::function<void(QWebSocket *, bool outside)> arrived;
    std::function<void()> quit; // without it nobody can ask
    std::function<bool()> unsaved; // whether the show could not be written, for who is about to quit

    Door(QObject *parent, const QByteArray &page, const QList<QByteArray> &hosts, bool outside)
        : QObject(parent), m_page(page), m_hosts(hosts), m_outside(outside), m_sockets("StageWire Console", QWebSocketServer::NonSecureMode)
    {
        connect(&m_sockets, &QWebSocketServer::originAuthenticationRequired, this, [this](QWebSocketCorsAuthenticator *who) {
            // A browser always says which page it is. Something else, such as Companion, has no page but needs a key.
            who->setAllowed(who->origin().isEmpty() || (who->origin().startsWith("http://") && m_hosts.contains(who->origin().mid(7).toUtf8())));
        });
        connect(&m_sockets, &QWebSocketServer::newConnection, this, [this] {
            while (QWebSocket *socket = m_sockets.nextPendingConnection())
            {
                socket->setParent(nullptr); // it outlives the door for a moment, see below
                m_inside.removeAll(nullptr);
                m_inside << socket;
                arrived(socket, m_outside || socket->origin().isEmpty());
            }
        });
    }

    /** Everyone goes when it closes, but not at once: the one who closes it may be in the middle of something. */
    ~Door() override
    {
        for (const QPointer<QWebSocket> &socket : m_inside)
            if (socket)
                QMetaObject::invokeMethod(socket, [socket] { if (socket) socket->abort(); }, Qt::QueuedConnection);
    }

    void listen(QTcpServer *server)
    {
        connect(server, &QTcpServer::newConnection, this, [this, server] {
            while (QTcpSocket *socket = server->nextPendingConnection())
                receive(socket);
        });
    }

private:
    void receive(QTcpSocket *socket)
    {
        connect(socket, &QTcpSocket::disconnected, socket, &QObject::deleteLater);
        if (m_outside)
        {
            if (m_open >= 32)
                return socket->abort();
            m_open++;
            connect(socket, &QObject::destroyed, this, [this, counted = std::make_shared<bool>(true)] { if (std::exchange(*counted, false)) m_open--; });
        }
        auto read = std::make_shared<QMetaObject::Connection>();
        auto late = new QTimer(socket); // for something that connects and says nothing
        late->setSingleShot(true);
        connect(late, &QTimer::timeout, socket, &QTcpSocket::abort);
        late->start(30000);
        *read = connect(socket, &QTcpSocket::readyRead, this, [this, socket, read, late] {
            if (!socket->isOpen())
                return;
            const QByteArray request = socket->peek(16384);
            if (!request.contains("\r\n\r\n"))
                return request.size() < 16384 ? void() : socket->abort();
            disconnect(*read);
            QByteArray host;
            bool upgrade = false, ours = false;
            for (const QByteArray &line : request.split('\n'))
            {
                if (line.toLower().startsWith("host:"))
                    host = line.mid(5).trimmed();
                if (line.toLower().startsWith("upgrade:"))
                    upgrade = line.toLower().contains("websocket");
                if (line.toLower().startsWith("x-console:"))
                    ours = true; // a web page can't send this header to us
            }
            const bool known = m_hosts.contains(host);
            if (upgrade && known)
            {
                delete late;
                socket->setParent(nullptr); // it belongs to the web socket now
                m_sockets.handleConnection(socket);
                emit socket->readyRead();
                return;
            }
            if (ours && known && quit && request.startsWith("POST /quit "))
            {
                socket->write("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                socket->disconnectFromHost();
                quit();
                return;
            }
            if (ours && known && unsaved && request.startsWith("GET /unsaved "))
            {
                socket->write(unsaved() ? "HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nyes" : "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nno");
                socket->disconnectFromHost();
                return;
            }
            const bool found = known && (request.startsWith("GET / ") || request.startsWith("GET /?"));
            socket->write(found ? "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n" : "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\n");
            const QByteArray body = found ? m_page : QByteArray("Not here");
            socket->write("X-Frame-Options: DENY\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + QByteArray::number(body.size()) + "\r\n\r\n");
            socket->write(body);
            socket->disconnectFromHost();
        });
    }

    QByteArray m_page;
    QList<QByteArray> m_hosts;
    bool m_outside;
    QWebSocketServer m_sockets;
    QList<QPointer<QWebSocket>> m_inside;
    int m_open = 0;
};
