![Linked sliders driving a sine wave and radial surface](preview.png)

# Axiom 0.2.0

## Windows 10 and 11 (x64)

Extract the entire **Axiom-Windows-x64.zip** archive and open **Axiom.exe** inside the Axiom folder. The unsigned portable app includes Electron. Keep its files together. Your workspace lives in the Windows Documents folder under Axiom. When moving between computers, close the app first, back up the destination and copy the entire vault, including Markdown files. Preferences are local to each computer.

To package from source, use Node.js 22+, npm and Python 3.10+. Run `npm ci`, `npm run build`, then `python windows/package.py`. The script downloads the pinned Electron runtime, verifies its SHA-256 checksum and writes the ZIP in the parent directory. To use an existing runtime ZIP, pass its path as the first argument. The Windows desktop workflow builds and smoke-tests the extracted app on a Windows runner.

For optional MCP access, enable Agent control in Settings. Use `cmd.exe` as the command with arguments `/d`, `/c` and the absolute path to the extracted `axiom-mcp.cmd`.

## Linux

Open **Axiom** from the Omarchy launcher with Super + Space, or run `axiom`. To use the web version, run `axiom web` and open [Axiom on this computer](http://127.0.0.1:43871). The desktop starts its own service when needed and stops that service on exit. Start the web service first if it should stay up.

## Try the model

1. Drag the amplitude or frequency slider in Wave playground. Both plots read the updated values. Hover over the curve to read coordinates, drag the plot in any direction to pan, and drag the surface to orbit.
2. Double-click Sine wave. Change its expression to `a*cos(b*x)` and save. The 3D node calls the same function as `f(sqrt(x^2+y^2))`.
3. Press C, click a source, then a destination. Alternatively hover over a card and drag its + onto a destination. Pull the middle of a wire away to disconnect. For a computed variable, give it a unique symbol and enter an expression using linked symbols. Purely visual links work between notes, flow blocks and decisions.
4. Switch between canvas, page and plain text in the top bar. Click the title to rename or move a page. Import a copy of a UTF-8 file with Ctrl O or drag it onto the canvas. Each Markdown note has a separate file. In a note, use `[[page name]]` for backlinks and `$x^2$` for inline math.
5. Double-click an equation to type math visually with MathLive, use its context menu, or edit raw LaTeX. In the raw field type a backslash and a prefix for suggestions. Alt 1 through Alt 7 insert common forms. Numeric plots use math expressions such as `sin(x)^2` with suggestions and a typeset preview. Arbitrary LaTeX does not evaluate as a plot.

## Graph controls

Right-click a node or use its ellipsis to open a menu at the pointer. Choose **Edit** or double-click the node. The editor opens beside the pointer and keeps the canvas in place. Drag the grip next to the title to move it. Notes include formatting tools and a Markdown preview. Save with Ctrl Enter or Ctrl S. When editing a graph, you can select beyond the field and use canvas sliders without dismissing the editor. Switching to a different tool can save your edits. Cancel or Escape discards the draft. Settings opens in a floating window. Drag the title bar to move it, or double-click it to minimize or restore it. Minimized settings retain unsaved changes. Ctrl S saves the focused settings window and Escape closes it without saving. Choose **Cursors** to customize the workspace pointer or switch to system cursors.

- Enter an expression, `y = 2`, `f(x) = sin(x)`, `x = 3`, `x² + y² = 9`, or a conditional such as `y = x < 0 ? -x : x`. Implicit 2D equations are drawn by sampling the zero contour. Small features and isolated roots can be missed. Only explicit functions of x can feed a downstream function input.
- Enter a surface as `z = sin(x)*cos(y)` or just the right side.
- Drag a 2D plot to pan horizontally and vertically. Drag a surface to rotate its front toward the pointer. Ctrl-scroll over the plot to zoom it independently. Regular scrolling zooms the board.
- Ctrl-scroll over a highlighted 2D axis to zoom that axis alone. At the origin or away from the axes, Ctrl-scroll zooms both. **1:1** preserves the center and horizontal scale and gives both axes equal units. The reset arrow restores the plot’s configured domain and camera.
- Resize a graph by its lower-right corner to crop or reveal content around the center. The curve or surface stays at the same scale. Ctrl-scroll changes the scale.

## Visual equation editor

Use Alt 1 through Alt 8 to insert math tools, or click a variable name to insert it at the cursor. Press **F** for a function starting at `sin(x)`. Select the expression and type `height*sin(x)`. Enter **50** beside height under Variables and save. The graph now has a matching input dot and a connected slider named height. Move the slider to update both the plot and the open editor. Use **Plain text** for direct expression editing, including conditional expressions. Standalone HTML uses plain text.

**Add variable** lets you start with a name and value. If the name is already in the equation, Axiom uses it there. Otherwise the editor shows how it will add the term, normally as an offset such as `+ height`. Use the checkmark to insert it before adding another one, or save directly. Empty input values stay unlinked. Saving a value for an existing slider updates every graph connected to that slider. The slider limits expand to fit larger values.

**Advanced** contains optional display settings. The function name identifies the output, for example f in f(x). The horizontal and vertical ranges are distances from the center of the reset view. A horizontal range of 6 displays −6 through 6 when centered at zero.

## Connecting variables

Try `height*sin(rate*x)+offset` in a function. Axiom detects the three distinct parameters. The independent variable x, the built-in sine function and constants like pi need no sliders. In a surface both x and y are independent. Use explicit multiplication between named parameters.

- **Create sliders** adds and connects all missing numeric controls in a single undoable action. Click an individual input to pick an existing variable or create just one. Dragging between an input and a variable works in either direction.
- Drag a slider's + onto a function. Axiom picks the matching free input or the only free one. If the choice is ambiguous, choose the destination in the picker. Dropping onto a specific input replaces its previous wire.
- A slider can have any display name. Its default symbol helps Axiom guess an input. Each wire remembers the chosen symbol separately. Renaming a slider does not change the expression. A repeated symbol uses one input. Unconnected inputs have no implicit value.
- Hover over an input to trace its source. Each named input keeps its own color after disconnecting. Connecting an output gives the wire and source card that color. If a source feeds multiple inputs, the first connection colors the card and each destination colors its own wire. Click the input to change the binding. Removing a symbol from a valid expression releases its wire and leaves its source on the board.

## Custom blocks

Open **Add node → Custom block** to enter a separate canvas. A new block starts with a working sine example. Double-click the finished card to reopen its editor. Use the left sidebar to add Input, Output, Arithmetic, Math function, If / Else, or motion nodes. You can also drag a wire onto empty space and pick a block input or output.

- Double-click an **Input** to name it. Its slider and number field control the preview value. That number is also the default when the input has no external wire.
- Connect any numeric result to an **Output**. Its name becomes a draggable output on the finished card. Give each input a distinct name, and do the same for outputs. Renaming a port preserves its wires. Deleting a port removes its external wires on save.
- **If / Else** compares A and B and returns Then when the comparison is true, Else otherwise. Wire or type any of those four values. Connect another conditional to Else to build another branch. **Math function** applies one transform, such as sine, absolute value or square root. Trigonometric functions use radians.
- **Save block** or Ctrl S commits the block as one undoable change. **Cancel** discards the builder draft. Inside the editor, undo and redo apply only to the draft. Use **Add node → Saved blocks** for an independent copy. Copies contain their own graphs. The editor currently supports numeric ports and a single level of composition.

For a two-output wave gate, keep the starter sine output. Add an input called threshold, an If / Else node and a second output called gate. Wire x to A, threshold to B, and the sine result to Then. Keep the greater-than comparison and set Else to zero. Wire the conditional to gate. Now the first output always gives `sin(x)`, while gate gives zero whenever `x ≤ threshold`.

## Selecting and copying nodes

With the Select tool active, drag from empty canvas to select every node the box touches. Shift-click toggles a node, and Shift-drag adds to the selection. Drag a selected node’s header to move the group. Use the Pan tool or middle-mouse drag to move the canvas.

Use Ctrl A to select all, Ctrl C to copy, Ctrl X to cut, and Ctrl V to paste. These also work with Command on Mac. Right-click a node for clipboard actions, or right-click empty canvas to paste at the pointer. The clipboard works across boards in the same Axiom window. Copies keep connections between selected nodes, including manual bends. Cut and paste each take one undo step.

## Wire gestures

Wires automatically route around intervening cards. **Shift-drag a segment** to add a bend. Drag its small ring to reposition it. Right-click and choose **Clear bends** to keep the end positions, or **Reset positions** to restore automatic routing at both ends. Keep some space between cards so the router can find a clear path.

A click on a wire does nothing. Drag either dot to another compatible card or pin it to a different spot on its own card. Drop a wire end on empty canvas to choose a compatible new node. Drag from an input to create a source such as a variable or pendulum. Drag from an output to create a consumer such as a graph or live note. Arrow keys and Enter also work in the menu. Escape preserves the original wire. Choose **Disconnect** to remove it. Adding and connecting take one undo step. Pull the middle more than 24 screen pixels and release to remove it. Press Escape during a drag to cancel. Right-click a wire or dot to delete the connection or reset both ends to automatic placement. Ctrl Z undoes these edits.

When upgrading, reopen Axiom after saving. Existing matching connections are recognized on load. The next save records their input names. Custom block connections use the optional seventh field for the source output ID. A connection in JSON starts with the source and destination IDs, followed by an optional input name and optional source and destination anchor pairs. Each anchor stores the side and relative position. An optional sixth field stores manual bend points in board coordinates.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| F1 or ? | Help |
| V, H, C | Select, pan, connect |
| N, F, E | Add note, function, equation |
| Ctrl K, Ctrl O, Ctrl N | Search, import, new canvas |
| Wheel, 0 | Zoom around pointer, fit all |
| Enter, Delete | Edit or remove selected node |
| Ctrl Z, Ctrl Shift Z | Undo, redo |
| Ctrl S | Flush pending save |
| Ctrl W, Ctrl Q | Close desktop window |

## Data and planning

- Edit cells directly, or edit the table node for comma-separated rows. Formulas support A1 references, arithmetic, SUM, AVG, MIN and MAX on ranges. Link a table to a chart to plot its first two columns. Edit the chart to choose bar, line or pie. Use simple unquoted values without embedded commas.
- Kanban tasks use one `Doing|Task name` per line. Clicking a task cycles it through To do, Doing and Done. Gantt rows use task, start and duration in numeric units.
- Circuit nodes draw simple series schematics from V, R and C. Physics nodes animate a small-angle pendulum with a length in meters. Draw freehand inside drawing nodes.
- JavaScript nodes run manually in an isolated frame and worker with a short timeout. The function body receives linked numeric `inputs`. A numeric return value is available downstream as `result`. Run only code you trust. Automatic recalculation covers math nodes and linked charts.

## Multiple equations and live outputs

- Open a graph and choose **Add equation**. Click a row to edit its expression or color. Both 2D and 3D graphs support multiple equations and share named inputs across their equations.
- Under **Numeric output**, choose one equation and set **At x**. For example, select `x^2` at `2` to send `4`. A surface also takes a y coordinate. Connect to a name such as `height` for that number, or to `f(x)` to call the selected function. Implicit curves have no single numeric output.
- Add a pendulum, enter a positive length or a length expression, and choose angle, angular velocity, horizontal position, length or period. Drag its output to an input dot. **Settings → Simulation** controls playback. The model uses the small-angle approximation.
- Use `{{height}}` in a note, table or other text card for a numeric input. Choose a source by clicking the colored dot. Tables can output a cell, sum, mean or row count. Notes can send a number, word count or character count. Drawings accept a scale input and report stroke or point counts. Code still requires a manual run.
- Drag a slider’s lower-right corner to scale the whole card. Board dots thin out while zooming out. Change the minimum spacing in **Settings → Canvas**.

## Oscillators and arithmetic

**Add node → Oscillator** gives you a moving point on a numbered line. Its output is the current x position. Double-click to set the endpoints and choose Linear or Pendulum movement. The endpoints accept any finite range. Enter the average speed directly on the card or connect a nonnegative value to **speed**. Zero holds the position. Speed changes preserve the current phase during a session.

At normal simulation speed, going from −50 to 50 at 25 x-units per second takes 4 seconds. A full cycle takes 8 seconds. Linear movement reverses instantly. Pendulum movement uses a cosine curve and reaches zero speed at each endpoint. The separate physical pendulum card accepts up to 180° and uses a small-angle approximation, so large swings are illustrative.

To scale a live value, right-click its numeric wire, choose **Insert arithmetic**, leave **Multiply** selected and type **50** into B. The original source feeds A and the result feeds the original destination. The two new wires route automatically. You can also add **Arithmetic** on its own or from a loose wire. Each side can be a constant or a wired value. Disconnecting restores the constant. Operations include addition, subtraction, multiplication, division, power, remainder, minimum and maximum. For subtraction and division the order is A − B and A ÷ B.

## Wait blocks

Use **Add node → Wait**, or right-click a numeric wire and choose **Insert wait**. Enter the delay in seconds on the card. Wait starts at zero and replays changes to `value` after the delay. Zero seconds passes the value straight through. Wait follows the simulation clock and accepts delays up to 300 seconds. Editing the delay clears pending changes. For a delayed tone, connect **Boolean gate → Wait → Tone Play**.

Wire a variable into **Delay (s)**, or click that input and choose **Create slider**. New signal changes use the current wired delay. Pending changes retain their scheduled times and play in order. Wired delays are clamped to 0.001–300 seconds to keep feedback causal. With the delay input disconnected, the card uses its local setting.

Feedback loops need a Wait with a delay greater than zero on the same canvas. For example, connect **NOT A → Wait → A** to alternate between 0 and 1 once per delay interval. Keep the Wait on the outer canvas when wiring feedback around a custom block.

## Boolean gates, LEDs, and tones

**Add node → Boolean** gives you a True/False switch you can wire anywhere a number is accepted. True sends 1 and False sends 0. Set unwired gate inputs with the True/False dropdowns. In **If / Else**, choose **A is True** or **A is False** to test a Boolean directly. Its local operands and branch values can be True, False, or a number.

**Add node → Boolean gate** offers all 16 functions of A and B, including NOT, NAND, NOR, XOR, XNOR, and implication. An input of 0 is false and any other number is true. Results are 0 or 1 and can drive another gate, a variable, or a device. Graph formulas also accept `and`, `or`, `xor`, and `not`. Try `(x > 0) and (x < 3)` in the graph's plain-text editor.

**RGB LED** has independent R, G, and B inputs from 0 to 255. Type constants or wire graph outputs into the channels. Values outside that range are clamped.

**Tone** gives you four waveforms and wireable Play, Pitch (Hz), Volume (%), Pan (%), and Detune (cents) inputs. Play defaults to 1 for continuous playback. Wire a gate or comparison into Play to control when the tone sounds. Click **Enable audio** once per window to hear tones on the active board. Use **Mute** on an individual card while editing. Tones stop when you leave the board or hide the page. Tone nodes also work inside custom blocks. Copy a wired patch into the block editor, then save it and play it from the parent board. Blocks containing a Tone can save without an Output. Mute on the outer card silences the whole block. RGB LEDs are available on the main canvas.

## Storage

The default vault is `~/Documents/Axiom`. Back up the entire directory. `workspace.json` stores folders, page names, node layout and links. The note file named by each node's file field contains its Markdown. Files use stable IDs so renaming nodes preserves paths. Removing a note retains its old Markdown on disk. Keep the app closed during external edits and reopen to read them. Use one editing window. A stale save is rejected if a different window or editor changed the vault. Export pending changes before reloading. Set AXIOM_VAULT and AXIOM_PORT before launch for a separate vault and port. The HTTP service binds to loopback and is intended for a trusted single-user machine.

The export menu covers the current board. PNG and PDF capture the graph, SVG embeds styled HTML and raster plots, and standalone HTML is an interactive copy without the vault service or visual math keyboard. JSON includes the board, Markdown lists its contents, and CSV uses the first table or node list. OBJ and glTF export the output equation of the selected or first surface. GIF and WebM render one rotation of that surface. The desktop uses its downloads directory. Test exports in your target viewer before sharing, especially SVG.

## Agent access

Use an external MCP client for local models. Register the command in [mcp.json](mcp.json) with a trusted MCP client. Enable **Settings → Agents & vault → Allow MCP in this window** in the desired Axiom window and save. This is per window and resets on reload. The last enabled window receives actions from any local client able to access your account's socket. Disable control to disconnect. A pink cursor indicates agent pointing and node actions. Change either cursor color in Settings.

The stdio tools are inspect, open, point, focus, add, edit, move and connect. Inspect returns active board content, page names and IDs, viewport and supported kinds. Edit accepts a zero-based `outputIndex`, `sampleX`, `sampleY` and `metric`. For an `oscillator`, set `min`, `max`, `rate` and `motion` (`linear` or `pendulum`). For an `operation`, set `op`, `A` and `B`. Inspect includes live numeric outputs. Point accepts a node ID or viewport coordinates. Move and add use board coordinates. Connect takes a source id and target id. For a block with multiple outputs, supply the output name or ID in `output`. Supply input to select a specific symbol, for example `{"id":"slider-id","target":"graph-id","input":"height"}`. The bridge does not expose arbitrary shell commands, code execution, desktop clicks or filesystem paths. It only controls Axiom. It cannot restrict other tools independently granted to an agent.

## Development

Requires Node.js 22+, npm, curl, Chromium, CMake, a C++17 compiler and Qt 6 with Quick, Quick Controls, DBus, SVG and WebEngine Quick. From the repository root run the following commands.

```sh
npm ci
npm run build
npm test
desktop/bin/test
cmake --install desktop/build --prefix "$HOME/.local"
```

Use `npm start` for the browser service from source. The desktop install includes its own copy of dist and server.mjs. Rebuild and reinstall after source edits. The check command `axiom check --json` prints the loaded vault, including note content.

## Automatic updates

Starting with 0.2.0, the installed Linux launcher and Windows desktop check [stable releases](https://github.com/GrhostCode/Axiom/releases) at startup. Axiom verifies the GitHub asset SHA-256 digest before staging a new version and again when reopening. Save your work and close the app normally. If you started a separate Linux web service, restart it too. Updates never force a restart.

**Settings → Updates** shows your version, release notes, a manual check and a download button when an update is available. Turn off the startup option and save to disable future checks and downloads. A previously verified download will still activate at launch. Source development servers and offline HTML copies do not self-update.

The shared update includes the workspace, local service, MCP implementation and Windows window code. The Qt host, Electron runtime and launcher bootstrap are bundled separately. Install a fresh desktop package for changes to those components. The update directory is separate from your vault. To fall back to the bundled version, close Axiom and rename the updates-v1 folder under %LOCALAPPDATA%\Axiom on Windows or $XDG_DATA_HOME/Axiom (usually ~/.local/share/Axiom) on Linux.

### Publishing

Use a stable three-part version in package.json and package-lock.json. Run `npm run release` and `npm test`. Push the tested commit and its matching vMAJOR.MINOR.PATCH tag. The release workflow tests the Windows package, validates the shared update and publishes both on GitHub. Ordinary commits do not trigger installation. Forks must change the repository name and numeric ID in updates.mjs before distributing builds.
