# chat-brain

A mod for Claude Code that draws your conversation as a floating galaxy, behind the chat.

- Every dot is a file or a tool, coloured by the folder it belongs to. Every diamond is something you asked for.
- A full line means a request touched a file. A dashed line means one file imports another.
- The button above the prompt opens the map with names. Rest the pointer on a dot to see what it is; pick a name in the list to light up what it is tied to.
- Claude gets a `recall` tool that reads the same map, so it can find what a change also reaches.

The text is in Hebrew. The conversation is shown in dark mode, and the galaxy takes the place of any other backdrop.

## Install

At the prompt of a terminal session:

```
/plugin install chat-brain --marketplace yairai4290-cyber/chat-brain
```

Answer `y` to add the marketplace, then choose a scope.

From a shell:

```
claude plugin install chat-brain --marketplace yairai4290-cyber/chat-brain
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `yairai4290-cyber/chat-brain`, then Add plugin.

Needs Python 3 on the computer. The galaxy is drawn by the desktop app; a terminal shows the lists alone.

## Use

The galaxy appears when a conversation starts. The button above the prompt, or `/brain`, opens the map, and `/brain <word>` picks the best match.

`/brain off` takes the galaxy, the button and the dark mode away in this conversation; `/brain` brings them back. It clears any other mod's theme too.

## Privacy

`brain.py` reads the conversation's transcript, and file names, imports and the first lines of the files it touched, on your computer. It only reads, and it opens no network connection. What the `recall` tool finds goes to Claude as part of the conversation. Files whose names look like keys, tokens or passwords are left out of the map.

## License

[MIT](LICENSE)
