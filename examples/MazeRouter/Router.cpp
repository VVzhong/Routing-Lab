// Change turnCost from 6 to 0, save and build again.
// 将 turnCost 从 6 改为 0，再次编译，观察路径变化。
#include <algorithm>
#include <array>
#include <fstream>
#include <iostream>
#include <queue>
#include <tuple>
#include <vector>
using namespace std;

constexpr int turnCost = 6;
constexpr int W = 33, H = 19;
constexpr int dx[] = {1,0,-1,0}, dy[] = {0,1,0,-1};
using Rect = array<int,4>;
const vector<Rect> blocks = {{6,6,8,10},{14,8,17,13},{23,5,25,10}};
using State = tuple<int,int,int,int>;
using Point = pair<int,int>;
int id(int x, int y, int d) { return (y*W+x)*5+d; }

int main() {
    if (turnCost < 0) return 2;
    vector<int> dist(W*H*5,100000000), prev(W*H*5,-1);
    priority_queue<State,vector<State>,greater<State>> q;
    vector<Point> trace, path;
    int start=id(1,9,4), last=-1;
    dist[start]=0;
    q.emplace(0,1,9,4);
    while(!q.empty()) {
        auto [cost,x,y,dir]=q.top(); q.pop();
        int cur=id(x,y,dir);
        if(cost!=dist[cur]) continue;
        trace.emplace_back(x,y);
        if(x==31 && y==9) { last=cur; break; }
        for(int d=0;d<4;d++) {
            int X=x+dx[d], Y=y+dy[d];
            if(X<0 || Y<0 || X>=W || Y>=H) continue;
            bool blocked=false;
            for(auto [l,b,r,t]:blocks)
                if(l<=X && X<=r && b<=Y && Y<=t) blocked=true;
            if(blocked) continue;
            int next=id(X,Y,d);
            int candidate=cost+1+((dir!=4 && dir!=d)?turnCost:0);
            if(candidate>=dist[next]) continue;
            dist[next]=candidate; prev[next]=cur;
            q.emplace(candidate,X,Y,d);
        }
    }
    if(last<0) return 1;
    for(int v=last; v>=0; v=prev[v]) path.emplace_back(v/5%W,v/5/W);
    reverse(path.begin(),path.end());
    ofstream out("routed.def");
    out << "VERSION 5.8 ;\nDESIGN detour ;\nUNITS DISTANCE MICRONS 1000 ;\n"
        << "DIEAREA ( 0 0 ) ( 33000 19000 ) ;\nBLOCKAGES " << blocks.size() << " ;\n";
    for(auto [l,b,r,t]:blocks)
        out<<"- LAYER metal2 RECT ( "<<1000*l<<" "<<1000*b<<" ) ( "<<1000*(r+1)<<" "<<1000*(t+1)<<" ) ;\n";
    out<<"END BLOCKAGES\nNETS 1 ;\n- signal_A + ROUTED metal2";
    for(size_t i=0;i<path.size();i++) {
        auto [x,y]=path[i];
        if(i && i+1<path.size() && (path[i-1].first==path[i+1].first ||
                                   path[i-1].second==path[i+1].second)) continue;
        out<<" ( "<<1000*x+500<<" "<<1000*y+500<<" )";
    }
    out<<" ;\nEND NETS\nEND DESIGN\n";
    ofstream steps("trace.csv");
    for(auto [x,y]:trace) steps<<1000*x+500<<","<<1000*y+500<<"\n";
    cout<<"turnCost="<<turnCost<<", expanded="<<trace.size()<<", distance="<<path.size()-1<<"\n";
    return out && steps ? 0 : 3;
}
