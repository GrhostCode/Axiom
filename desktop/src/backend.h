#pragma once
#include <QObject>
#include <QUrl>

class Backend : public QObject {
    Q_OBJECT
    Q_PROPERTY(QUrl workspace READ workspace CONSTANT)
public:
    QUrl workspace() const;
};
