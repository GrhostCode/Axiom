#include "backend.h"

QUrl Backend::workspace() const {
    const QUrl url(qEnvironmentVariable("AXIOM_URL"));
    if (url.scheme() == "http" && url.host() == "127.0.0.1")
        return url;
    return QUrl("about:blank");
}
