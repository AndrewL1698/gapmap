# Glossary

Domain language for GapMap. Implementation details live in `docs/ARCHITECTURE.md`, not here.

**Group**
A study group for one course. Everything in GapMap belongs to exactly one group and is visible only to its members.
_Avoid:_ team (an implementation term), class, room.

**Member**
A signed-in person who belongs to a group. The member who created the group is its **owner**.

**Invite link**
A link that carries a group's invite code. A signed-in person who opens it becomes a member.

**Syllabus**
Course text a member pastes in (or loads from a text file). It is the input for generating the map.

**Topic**
One unit of course content: a title, a one-line summary, and optionally the week it is taught. Topics are the stable things that ratings, assessments, and questions refer to.
_Avoid:_ node (that's the topic's placement), concept.

**Node**
A topic's placement on the map. A topic has at most one node. Deleting a node does not delete the topic. The topic becomes **unplaced**.

**Unplaced topic**
A topic with no node on the map. It can be placed again or deleted for good.

**Edge**
A connection between two topics on the map. It is either a **prerequisite** (directed: A must come before B) or **related** (undirected).

**Map**
The group's shared canvas of nodes and edges.

**Assessment**
A graded event from the syllabus (exam, quiz, project) with an optional date and the topics it covers.

**Confidence rating**
One member's self-rating on one topic: red (0), yellow (1), or green (2). Each member has at most one rating per topic.

**Group confidence**
The average of all members' confidence ratings on a topic. A topic nobody has rated has no group confidence. It is **unrated**, not "red".

**Gap / Weakest topics**
Rated topics ranked by group confidence, lowest first.

**Study session**
A live, host-led meeting that targets one assessment's topics. It moves through phases: **lobby → pre-test → study → post-test → results**.

**Host**
The member who started a session and controls its phases and blocks.

**Pre-test / Post-test**
Short multiple-choice quizzes on the session's topics, taken individually before and after studying. They use different questions on the same topics.

**Outline**
The ordered plan for the study phase, made of **blocks**. Weaker topics come first and get more time.

**Block**
One timed step of the outline: a topic, a goal, an activity, and a length in minutes.

**Accuracy**
The share of questions on a topic answered correctly in a given test, for the whole group or for one member.
