// Requests and one web socket to StageWire, in a thread of their own: a slow network or a secure
// connection being set up must not hold up the rules. The rules decide what to say (app/src/engine/stagewire.js).
#pragma once

#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QThread>
#include <QWebSocket>
#include <functional>

class Web : public QObject
{
public:
    // Both are called in the thread that made this
    std::function<void(int id, int status, const QString &text, const QString &url)> answered;
    std::function<void(const QString &what, const QString &text)> heard;

    Web()
    {
        m_worker.moveToThread(&m_thread);
        m_thread.setObjectName("web");
        m_thread.start(QThread::LowPriority);
    }
    ~Web() override
    {
        // What belongs to the thread goes there
        QMetaObject::invokeMethod(&m_worker, [this] { drop(); delete m_net; m_net = nullptr; }, Qt::BlockingQueuedConnection);
        m_thread.quit();
        m_thread.wait();
    }

    void request(int id, const QString &method, const QString &url, const QString &headers, const QString &body)
    {
        QMetaObject::invokeMethod(&m_worker, [=] {
            if (!m_net)
                m_net = new QNetworkAccessManager;
            QNetworkRequest request{QUrl(url)};
            const QJsonObject wanted = QJsonDocument::fromJson(headers.toUtf8()).object();
            for (auto h = wanted.begin(); h != wanted.end(); ++h)
                request.setRawHeader(h.key().toUtf8(), h.value().toString().toUtf8());
            // The key is in the headers, so only a plain page may send us somewhere else
            const bool plain = !wanted.contains("authorization") && !wanted.contains("x-refresh-token") && method == "GET";
            request.setAttribute(QNetworkRequest::RedirectPolicyAttribute, plain ? QNetworkRequest::NoLessSafeRedirectPolicy : QNetworkRequest::ManualRedirectPolicy);
            request.setAttribute(QNetworkRequest::CookieLoadControlAttribute, QNetworkRequest::Manual);
            request.setAttribute(QNetworkRequest::CookieSaveControlAttribute, QNetworkRequest::Manual);
            request.setAttribute(QNetworkRequest::CacheLoadControlAttribute, QNetworkRequest::AlwaysNetwork);
            request.setTransferTimeout(20000);
            QNetworkReply *reply = m_net->sendCustomRequest(request, method.toUtf8(), body.toUtf8());
            QObject::connect(reply, &QNetworkReply::finished, &m_worker, [=] {
                const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                const QString text = status ? QString::fromUtf8(reply->readAll()) : reply->errorString();
                const QString at = reply->url().toString();
                reply->deleteLater();
                QMetaObject::invokeMethod(this, [=] { answered(id, status, text, at); });
            });
        });
    }

    void open(const QString &url)
    {
        QMetaObject::invokeMethod(&m_worker, [=] {
            drop();
            m_socket = new QWebSocket;
            QWebSocket *socket = m_socket;
            const auto say = [this](const QString &what, const QString &text) {
                QMetaObject::invokeMethod(this, [=] { heard(what, text); });
            };
            QObject::connect(socket, &QWebSocket::connected, &m_worker, [=] { say("open", {}); });
            QObject::connect(socket, &QWebSocket::textMessageReceived, &m_worker, [=](const QString &text) { say("text", text); });
            // It also says this when it never got through
            QObject::connect(socket, &QWebSocket::disconnected, &m_worker, [=] { say("closed", socket->errorString()); });
            socket->open(QUrl(url));
        });
    }
    void send(const QString &text)
    {
        QMetaObject::invokeMethod(&m_worker, [=] {
            // On a slow line the light is left out rather than sent too late
            if (m_socket && m_socket->isValid() && m_socket->bytesToWrite() < 256 * 1024)
                m_socket->sendTextMessage(text);
        });
    }
    void close()
    {
        QMetaObject::invokeMethod(&m_worker, [this] { drop(); });
    }

private:
    void drop()
    {
        if (!m_socket)
            return;
        m_socket->disconnect(); // what it still has to say is about the past
        m_socket->close();
        m_socket->deleteLater();
        m_socket = nullptr;
    }

    QThread m_thread;
    QObject m_worker;
    QNetworkAccessManager *m_net = nullptr;
    QWebSocket *m_socket = nullptr;
};
