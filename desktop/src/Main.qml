import QtQuick
import QtQuick.Controls
import QtWebEngine

ApplicationWindow {
    id: win
    width: 1440
    height: 900
    minimumWidth: 720
    minimumHeight: 500
    visible: true
    title: "Axiom"
    color: theme.background
    property bool readyToClose: false
    onClosing: function(close) {
        if (readyToClose || web.url.toString() === "about:blank") return
        close.accepted = false
        web.runJavaScript("window.axiomClean ? window.axiomClean() : true", function(ok) {
            if (ok) { win.readyToClose = true; win.close() }
            else caution.open()
        })
    }
    Dialog {
        id: caution
        anchors.centerIn: parent
        title: qsTr("Unsaved changes")
        modal: true
        Label { text: qsTr("Wait for saving to finish or discard changes?") }
        standardButtons: Dialog.Cancel | Dialog.Discard
        onDiscarded: { win.readyToClose = true; win.close() }
    }
    WebEngineProfile {
        id: localProfile
        storageName: "Axiom"
        offTheRecord: false
        onDownloadRequested: function(download) { download.accept() }
        onDownloadFinished: function(download) {
            web.runJavaScript("window.axiomToast?.(" + JSON.stringify(download.state === WebEngineDownloadRequest.DownloadCompleted ? download.downloadDirectory + "/" + download.downloadFileName : download.interruptReasonString) + ")")
        }
    }
    WebEngineView {
        id: web
        objectName: "workspace"
        anchors.fill: parent
        profile: localProfile
        url: backend.workspace
        focus: true
        backgroundColor: win.color
        function syncTheme() {
            runJavaScript("window.axiomTheme?.(" + JSON.stringify([theme.accent.toString(), theme.background.toString(), theme.foreground.toString(), theme.light]) + ")")
        }
        onLoadingChanged: function(info) {
            if (info.status === WebEngineView.LoadSucceededStatus) syncTheme()
        }
        Connections {
            target: theme
            function onChanged() { web.syncTheme() }
        }
    }
    Shortcut { sequence: "Ctrl+Q"; onActivated: win.close() }
    Shortcut { sequence: "Ctrl+W"; onActivated: win.close() }
}
